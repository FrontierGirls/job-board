-- Frontier Job Board: administrator API
--
-- Every function here is SECURITY DEFINER and starts with require_admin(), so
-- the checks hold no matter which frontend calls them (Next.js fallback UI or
-- a replacement frontend). Call them with supabase.rpc('<name>', {...}) using
-- the signed-in user's session. See docs/BACKEND_CONTRACT.md.

-- ---------------------------------------------------------------------------
-- Internal helpers (not callable by clients)
-- ---------------------------------------------------------------------------

create or replace function public._log_job_event(
  p_job_id uuid, p_action text, p_from text, p_to text,
  p_actor uuid, p_note text default null, p_details jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.job_events (job_id, action, from_status, to_status, actor_id, note, details)
  values (p_job_id, p_action, p_from, p_to, p_actor, nullif(btrim(p_note), ''), coalesce(p_details, '{}'::jsonb));
$$;

-- Another live job with the same normalised company|title from a different
-- source. Only checked when the company is known, so generic titles from
-- unknown employers are not lumped together.
create or replace function public._find_possible_duplicate(p_job_id uuid, p_fingerprint text, p_source_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select j.id
  from public.jobs j
  where p_fingerprint is not null
    and p_fingerprint not like '|%'
    and j.fingerprint = p_fingerprint
    and j.id <> p_job_id
    and j.source_id <> p_source_id
    and j.status in ('pending', 'published')
  order by j.first_seen_at
  limit 1;
$$;

create or replace function public._source_config_problem(p_connector text, p_config jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_connector
    when 'greenhouse'      then case when coalesce(p_config ->> 'board_token', '') = '' then 'Greenhouse sources need a board_token (the name in job-boards.greenhouse.io/<board_token>)' end
    when 'lever'           then case when coalesce(p_config ->> 'company', '') = '' then 'Lever sources need a company (the name in jobs.lever.co/<company>)' end
    when 'ashby'           then case when coalesce(p_config ->> 'organization', '') = '' then 'Ashby sources need an organization (the name in jobs.ashbyhq.com/<organization>)' end
    when 'smartrecruiters' then case when coalesce(p_config ->> 'company_id', '') = '' then 'SmartRecruiters sources need a company_id (the name in jobs.smartrecruiters.com/<company_id>)' end
    else null
  end;
$$;

create or replace function public._fail_stale_runs()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.discovery_runs
  set status = 'failed',
      finished_at = now(),
      error = concat_ws(E'\n', error,
        'Marked failed automatically: no progress for 60 minutes (the workflow did not start or stopped unexpectedly). It is safe to run discovery again.')
  where status in ('queued', 'running')
    and coalesce(started_at, requested_at) < now() - interval '60 minutes';
$$;

-- ---------------------------------------------------------------------------
-- Job moderation
-- ---------------------------------------------------------------------------

-- Approve and publish. p_checklist must answer every item with 'yes' or
-- 'uncertain'; any 'uncertain' answer needs a note (documented uncertainty).
-- Example: {"employer_legitimate":"yes","application_link_works":"yes",
--           "role_is_live":"yes","deadline_valid":"uncertain","uk_eligible":"yes"}
create or replace function public.admin_approve_job(p_job_id uuid, p_checklist jsonb, p_note text default null)
returns public.jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job       public.jobs;
  v_from      text;
  v_key       text;
  v_val       text;
  v_uncertain boolean := false;
  v_required  text[] := array['employer_legitimate', 'application_link_works', 'role_is_live', 'deadline_valid', 'uk_eligible'];
  v_answers   jsonb := '{}'::jsonb;
begin
  perform public.require_admin();

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  v_from := v_job.status;

  if v_from = 'published' then
    raise exception 'This job is already published' using errcode = '22023';
  end if;
  if v_job.deadline is not null and v_job.deadline < current_date then
    raise exception 'The closing date has passed. Correct the deadline or reject the job.' using errcode = '22023';
  end if;

  foreach v_key in array v_required loop
    v_val := p_checklist ->> v_key;
    if v_val is null or v_val not in ('yes', 'uncertain') then
      raise exception 'Checklist item "%" must be answered yes or uncertain. If the answer is no, reject the job.', v_key
        using errcode = '22023';
    end if;
    if v_val = 'uncertain' then
      v_uncertain := true;
    end if;
    v_answers := v_answers || jsonb_build_object(v_key, v_val);
  end loop;

  if v_uncertain and coalesce(btrim(p_note), '') = '' then
    raise exception 'Add a note explaining the items marked uncertain' using errcode = '22023';
  end if;

  update public.jobs
  set status = 'published',
      published_at = now(),
      reviewed_at = now(),
      reviewed_by = auth.uid(),
      verification_status = case when v_uncertain then 'uncertain' else 'verified' end,
      verification = jsonb_build_object(
        'checklist', v_answers,
        'note', nullif(btrim(p_note), ''),
        'checked_at', now(),
        'checked_by', auth.uid()
      ),
      closed_reason = null,
      closed_at = null,
      missed_runs = 0
  where id = p_job_id
  returning * into v_job;

  perform public._log_job_event(p_job_id, 'approved', v_from, 'published', auth.uid(), p_note,
    jsonb_build_object('checklist', v_answers));
  return v_job;
end;
$$;

create or replace function public.admin_reject_job(p_job_id uuid, p_note text default null)
returns public.jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job  public.jobs;
  v_from text;
begin
  perform public.require_admin();
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  v_from := v_job.status;
  if v_from = 'rejected' then
    raise exception 'This job is already rejected' using errcode = '22023';
  end if;

  update public.jobs
  set status = 'rejected', reviewed_at = now(), reviewed_by = auth.uid()
  where id = p_job_id
  returning * into v_job;

  perform public._log_job_event(p_job_id, 'rejected', v_from, 'rejected', auth.uid(), p_note);
  return v_job;
end;
$$;

-- Unpublish / remove from the board without rejecting it as irrelevant.
create or replace function public.admin_archive_job(p_job_id uuid, p_note text default null)
returns public.jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job  public.jobs;
  v_from text;
begin
  perform public.require_admin();
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  v_from := v_job.status;
  if v_from not in ('published', 'pending') then
    raise exception 'Only published or pending jobs can be archived (this job is %)', v_from using errcode = '22023';
  end if;

  update public.jobs
  set status = 'archived', reviewed_at = now(), reviewed_by = auth.uid(),
      closed_reason = 'archived_by_admin', closed_at = now()
  where id = p_job_id
  returning * into v_job;

  perform public._log_job_event(p_job_id, 'archived', v_from, 'archived', auth.uid(), p_note);
  return v_job;
end;
$$;

-- Send a rejected, archived or expired job back to the pending queue.
create or replace function public.admin_restore_job(p_job_id uuid, p_note text default null)
returns public.jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job  public.jobs;
  v_from text;
begin
  perform public.require_admin();
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  v_from := v_job.status;
  if v_from not in ('rejected', 'archived', 'expired') then
    raise exception 'Only rejected, archived or expired jobs can be restored (this job is %)', v_from using errcode = '22023';
  end if;

  update public.jobs
  set status = 'pending', closed_reason = null, closed_at = null, missed_runs = 0
  where id = p_job_id
  returning * into v_job;

  perform public._log_job_event(p_job_id, 'restored', v_from, 'pending', auth.uid(), p_note);
  return v_job;
end;
$$;

-- Edit a job. p_changes is an object of editable fields, e.g.
--   {"title": "Business Analyst", "deadline": "2027-01-10", "region": "london"}
-- Use null or "" to clear an optional field. Edited fields are locked so the
-- next discovery run does not overwrite them. Published jobs stay published.
create or replace function public.admin_update_job(p_job_id uuid, p_changes jsonb)
returns public.jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_allowed text[] := array[
    'title', 'company', 'location', 'region', 'workplace_type', 'opportunity_type', 'seniority',
    'role_family', 'description', 'salary', 'apply_url', 'posted_at', 'deadline',
    'uk_eligibility', 'eligibility_notes', 'sponsorship', 'internal_notes'];
  v_keys  text[];
  v_bad   text[];
  v_old   public.jobs;
  v_new   public.jobs;
  v_diff  jsonb;
  v_lock  text[];
begin
  perform public.require_admin();

  if p_changes is null or jsonb_typeof(p_changes) <> 'object' then
    raise exception 'Changes must be a JSON object' using errcode = '22023';
  end if;

  select array_agg(k) into v_keys from jsonb_object_keys(p_changes) k;
  if v_keys is null then
    raise exception 'No changes supplied' using errcode = '22023';
  end if;

  select array_agg(k) into v_bad from unnest(v_keys) k where not (k = any (v_allowed));
  if v_bad is not null then
    raise exception 'These fields cannot be edited: %', array_to_string(v_bad, ', ') using errcode = '22023';
  end if;

  if p_changes ? 'title' and coalesce(btrim(p_changes ->> 'title'), '') = '' then
    raise exception 'Title cannot be empty' using errcode = '22023';
  end if;
  if p_changes ? 'apply_url' and coalesce(p_changes ->> 'apply_url', '') !~* '^https?://' then
    raise exception 'The application link must start with http:// or https://' using errcode = '22023';
  end if;

  select * into v_old from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;

  update public.jobs j set
    title             = case when p_changes ? 'title' then btrim(p_changes ->> 'title') else j.title end,
    company           = case when p_changes ? 'company' then nullif(btrim(p_changes ->> 'company'), '') else j.company end,
    location          = case when p_changes ? 'location' then nullif(btrim(p_changes ->> 'location'), '') else j.location end,
    region            = case when p_changes ? 'region' then coalesce(nullif(p_changes ->> 'region', ''), 'unknown') else j.region end,
    workplace_type    = case when p_changes ? 'workplace_type' then coalesce(nullif(p_changes ->> 'workplace_type', ''), 'unknown') else j.workplace_type end,
    opportunity_type  = case when p_changes ? 'opportunity_type' then coalesce(nullif(p_changes ->> 'opportunity_type', ''), 'job') else j.opportunity_type end,
    seniority         = case when p_changes ? 'seniority' then coalesce(nullif(p_changes ->> 'seniority', ''), 'unknown') else j.seniority end,
    role_family       = case when p_changes ? 'role_family' then nullif(btrim(p_changes ->> 'role_family'), '') else j.role_family end,
    description       = case when p_changes ? 'description' then nullif(btrim(p_changes ->> 'description'), '') else j.description end,
    salary            = case when p_changes ? 'salary' then nullif(btrim(p_changes ->> 'salary'), '') else j.salary end,
    apply_url         = case when p_changes ? 'apply_url' then btrim(p_changes ->> 'apply_url') else j.apply_url end,
    posted_at         = case when p_changes ? 'posted_at' then nullif(p_changes ->> 'posted_at', '')::timestamptz else j.posted_at end,
    deadline          = case when p_changes ? 'deadline' then nullif(p_changes ->> 'deadline', '')::date else j.deadline end,
    deadline_source   = case when p_changes ? 'deadline' then
                          case when nullif(p_changes ->> 'deadline', '') is null then null else 'admin' end
                        else j.deadline_source end,
    uk_eligibility    = case when p_changes ? 'uk_eligibility' then coalesce(nullif(p_changes ->> 'uk_eligibility', ''), 'unknown') else j.uk_eligibility end,
    eligibility_notes = case when p_changes ? 'eligibility_notes' then nullif(btrim(p_changes ->> 'eligibility_notes'), '') else j.eligibility_notes end,
    sponsorship       = case when p_changes ? 'sponsorship' then coalesce(nullif(p_changes ->> 'sponsorship', ''), 'unknown') else j.sponsorship end,
    internal_notes    = case when p_changes ? 'internal_notes' then nullif(btrim(p_changes ->> 'internal_notes'), '') else j.internal_notes end
  where j.id = p_job_id
  returning * into v_new;

  -- Which fields actually changed?
  select jsonb_object_agg(
           k,
           case when k in ('description', 'internal_notes')
                then jsonb_build_object('changed', true)
                else jsonb_build_object('from', to_jsonb(v_old) -> k, 'to', to_jsonb(v_new) -> k) end)
  into v_diff
  from unnest(v_keys) k
  where (to_jsonb(v_old) -> k) is distinct from (to_jsonb(v_new) -> k);

  if v_diff is null then
    return v_new;
  end if;

  -- Lock changed listing fields against future ingestion overwrites, and clear
  -- review flags the admin has now resolved by editing.
  select array(
    select distinct f from unnest(v_new.locked_fields || array(
      select k from jsonb_object_keys(v_diff) k where k <> 'internal_notes')) f
    order by f)
  into v_lock;

  update public.jobs j set
    locked_fields = v_lock,
    review_flags = array(
      select f from unnest(j.review_flags) f
      where not (
        (f = 'unknown_posting_date'   and 'posted_at' = any (v_lock)) or
        (f = 'unknown_deadline'       and 'deadline' = any (v_lock)) or
        (f = 'uk_eligibility_unclear' and 'uk_eligibility' = any (v_lock)) or
        (f = 'location_unclear'       and 'region' = any (v_lock)) or
        (f in ('link_unverified', 'link_broken') and 'apply_url' = any (v_lock))
      ))
  where j.id = p_job_id
  returning * into v_new;

  perform public._log_job_event(p_job_id, 'edited', v_old.status, v_new.status, auth.uid(), null,
    jsonb_build_object('changes', v_diff));
  return v_new;
end;
$$;

-- Manually add a job (e.g. from an employer partner). It enters the pending
-- queue like any other job and is published through admin_approve_job().
create or replace function public.admin_create_job(p_job jsonb)
returns public.jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source uuid;
  v_job    public.jobs;
  v_dup    uuid;
begin
  perform public.require_admin();

  if p_job is null or jsonb_typeof(p_job) <> 'object' then
    raise exception 'Job details must be a JSON object' using errcode = '22023';
  end if;
  if coalesce(btrim(p_job ->> 'title'), '') = '' then
    raise exception 'Title is required' using errcode = '22023';
  end if;
  if coalesce(p_job ->> 'apply_url', '') !~* '^https?://' then
    raise exception 'An application link starting with http:// or https:// is required' using errcode = '22023';
  end if;

  select id into v_source from public.sources where key = 'manual';
  if v_source is null then
    raise exception 'The "manual" source is missing. Re-run the reference data migration.' using errcode = 'P0002';
  end if;

  insert into public.jobs (
    source_id, source_job_id, title, company, location, region, workplace_type, opportunity_type,
    seniority, role_family, description, salary, apply_url, source_url, posted_at, deadline,
    deadline_source, uk_eligibility, eligibility_notes, sponsorship, internal_notes, is_manual,
    locked_fields, first_seen_at, last_seen_at, review_flags
  ) values (
    v_source,
    gen_random_uuid()::text,
    btrim(p_job ->> 'title'),
    nullif(btrim(p_job ->> 'company'), ''),
    nullif(btrim(p_job ->> 'location'), ''),
    coalesce(nullif(p_job ->> 'region', ''), 'unknown'),
    coalesce(nullif(p_job ->> 'workplace_type', ''), 'unknown'),
    coalesce(nullif(p_job ->> 'opportunity_type', ''), 'job'),
    coalesce(nullif(p_job ->> 'seniority', ''), 'unknown'),
    nullif(btrim(p_job ->> 'role_family'), ''),
    nullif(btrim(p_job ->> 'description'), ''),
    nullif(btrim(p_job ->> 'salary'), ''),
    btrim(p_job ->> 'apply_url'),
    nullif(btrim(p_job ->> 'source_url'), ''),
    nullif(p_job ->> 'posted_at', '')::timestamptz,
    nullif(p_job ->> 'deadline', '')::date,
    case when nullif(p_job ->> 'deadline', '') is null then null else 'admin' end,
    coalesce(nullif(p_job ->> 'uk_eligibility', ''), 'unknown'),
    nullif(btrim(p_job ->> 'eligibility_notes'), ''),
    coalesce(nullif(p_job ->> 'sponsorship', ''), 'unknown'),
    nullif(btrim(p_job ->> 'internal_notes'), ''),
    true,
    array['apply_url', 'company', 'deadline', 'description', 'eligibility_notes', 'location', 'opportunity_type',
          'posted_at', 'region', 'role_family', 'salary', 'seniority', 'sponsorship', 'title', 'uk_eligibility',
          'workplace_type'],
    now(),
    now(),
    array_remove(array[
      case when nullif(p_job ->> 'posted_at', '') is null then 'unknown_posting_date' end,
      case when nullif(p_job ->> 'deadline', '') is null then 'unknown_deadline' end,
      case when coalesce(nullif(p_job ->> 'uk_eligibility', ''), 'unknown') = 'unknown' then 'uk_eligibility_unclear' end
    ], null)
  )
  returning * into v_job;

  v_dup := public._find_possible_duplicate(v_job.id, v_job.fingerprint, v_source);
  if v_dup is not null then
    update public.jobs
    set possible_duplicate_of = v_dup, review_flags = array_append(review_flags, 'possible_duplicate')
    where id = v_job.id
    returning * into v_job;
  end if;

  perform public._log_job_event(v_job.id, 'created', null, 'pending', auth.uid());
  return v_job;
end;
$$;

-- ---------------------------------------------------------------------------
-- Sources
-- ---------------------------------------------------------------------------

-- Enable or disable a connector. Enabling requires the admin to confirm the
-- source's terms, access, attribution and rate limits have been checked.
create or replace function public.admin_set_source_enabled(
  p_source_id uuid, p_enabled boolean, p_terms_confirmed boolean default false
)
returns public.sources
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_src     public.sources;
  v_problem text;
begin
  perform public.require_admin();
  select * into v_src from public.sources where id = p_source_id for update;
  if not found then
    raise exception 'Source not found' using errcode = 'P0002';
  end if;

  if p_enabled then
    if v_src.connector in ('manual', 'catalogue') then
      raise exception '% is a catalogue candidate with no supported connector, so it cannot be enabled', v_src.name
        using errcode = '22023';
    end if;
    if v_src.terms_status = 'restricted' then
      raise exception '% is marked restricted. Change its terms status before enabling.', v_src.name using errcode = '22023';
    end if;
    v_problem := public._source_config_problem(v_src.connector, v_src.config);
    if v_problem is not null then
      raise exception '%', v_problem using errcode = '22023';
    end if;
    if v_src.terms_status <> 'permitted' and not coalesce(p_terms_confirmed, false) then
      raise exception 'Confirm you have checked the terms, access, attribution and rate limits for % before enabling it', v_src.name
        using errcode = '22023';
    end if;

    update public.sources
    set enabled = true,
        terms_status = 'permitted',
        terms_checked_at = case when v_src.terms_status <> 'permitted' or p_terms_confirmed then now() else terms_checked_at end,
        terms_checked_by = case when v_src.terms_status <> 'permitted' or p_terms_confirmed then auth.uid() else terms_checked_by end
    where id = p_source_id
    returning * into v_src;
  else
    update public.sources set enabled = false where id = p_source_id returning * into v_src;
  end if;

  return v_src;
end;
$$;

-- Create or update a source. New sources start disabled.
-- Create: {"key":"acme","name":"Acme Ltd","connector":"greenhouse","config":{"board_token":"acme"},
--          "website":"https://acme.com/careers","attribution":"Acme careers","notes":"..."}
-- Update: include "id"; key and connector cannot change.
create or replace function public.admin_upsert_source(p_source jsonb)
returns public.sources
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_src       public.sources;
  v_connector text;
  v_config    jsonb;
  v_problem   text;
  v_terms     text;
begin
  perform public.require_admin();

  if p_source is null or jsonb_typeof(p_source) <> 'object' then
    raise exception 'Source details must be a JSON object' using errcode = '22023';
  end if;
  if p_source ? 'config' and jsonb_typeof(p_source -> 'config') <> 'object' then
    raise exception 'config must be a JSON object' using errcode = '22023';
  end if;

  v_terms := nullif(p_source ->> 'terms_status', '');
  if v_terms is not null and v_terms not in ('unverified', 'permitted', 'restricted') then
    raise exception 'terms_status must be unverified, permitted or restricted' using errcode = '22023';
  end if;

  if nullif(p_source ->> 'id', '') is not null then
    select * into v_src from public.sources where id = (p_source ->> 'id')::uuid for update;
    if not found then
      raise exception 'Source not found' using errcode = 'P0002';
    end if;
    v_config := coalesce(p_source -> 'config', v_src.config);
    v_problem := public._source_config_problem(v_src.connector, v_config);
    if v_problem is not null and v_src.enabled then
      raise exception '%', v_problem using errcode = '22023';
    end if;

    update public.sources set
      name        = coalesce(nullif(btrim(p_source ->> 'name'), ''), name),
      website     = case when p_source ? 'website' then nullif(btrim(p_source ->> 'website'), '') else website end,
      config      = v_config,
      attribution = case when p_source ? 'attribution' then nullif(btrim(p_source ->> 'attribution'), '') else attribution end,
      notes       = case when p_source ? 'notes' then nullif(btrim(p_source ->> 'notes'), '') else notes end,
      terms_status = coalesce(v_terms, terms_status),
      enabled     = case when coalesce(v_terms, terms_status) <> 'permitted' then false else enabled end
    where id = v_src.id
    returning * into v_src;
    return v_src;
  end if;

  v_connector := p_source ->> 'connector';
  if v_connector is null or v_connector in ('manual') then
    raise exception 'Choose a connector for the new source' using errcode = '22023';
  end if;
  if coalesce(btrim(p_source ->> 'name'), '') = '' then
    raise exception 'Name is required' using errcode = '22023';
  end if;
  if coalesce(p_source ->> 'key', '') !~ '^[a-z0-9][a-z0-9_-]{1,62}$' then
    raise exception 'Key must be 2-63 lowercase letters, numbers, hyphens or underscores' using errcode = '22023';
  end if;
  if exists (select 1 from public.sources where key = p_source ->> 'key') then
    raise exception 'A source with key "%" already exists', p_source ->> 'key' using errcode = '23505';
  end if;

  v_config := coalesce(p_source -> 'config', '{}'::jsonb);
  v_problem := public._source_config_problem(v_connector, v_config);
  if v_problem is not null then
    raise exception '%', v_problem using errcode = '22023';
  end if;

  insert into public.sources (key, name, website, connector, config, enabled, terms_status, attribution, notes)
  values (
    p_source ->> 'key',
    btrim(p_source ->> 'name'),
    nullif(btrim(p_source ->> 'website'), ''),
    v_connector,
    v_config,
    false,
    case when v_terms = 'restricted' then 'restricted' else 'unverified' end,
    nullif(btrim(p_source ->> 'attribution'), ''),
    nullif(btrim(p_source ->> 'notes'), '')
  )
  returning * into v_src;
  return v_src;
end;
$$;

-- ---------------------------------------------------------------------------
-- Role families and settings
-- ---------------------------------------------------------------------------

-- {"id": optional, "name": "...", "job_titles": [...], "match_terms": [...],
--  "search_terms": [...], "enabled": true, "sort_order": 10}
create or replace function public.admin_upsert_role_family(p_family jsonb)
returns public.role_families
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.role_families;
begin
  perform public.require_admin();
  if p_family is null or jsonb_typeof(p_family) <> 'object' then
    raise exception 'Role family must be a JSON object' using errcode = '22023';
  end if;

  if nullif(p_family ->> 'id', '') is not null then
    update public.role_families set
      name         = coalesce(nullif(btrim(p_family ->> 'name'), ''), name),
      job_titles   = case when p_family ? 'job_titles' then array(select btrim(x) from jsonb_array_elements_text(p_family -> 'job_titles') x where btrim(x) <> '') else job_titles end,
      match_terms  = case when p_family ? 'match_terms' then array(select lower(btrim(x)) from jsonb_array_elements_text(p_family -> 'match_terms') x where btrim(x) <> '') else match_terms end,
      search_terms = case when p_family ? 'search_terms' then array(select btrim(x) from jsonb_array_elements_text(p_family -> 'search_terms') x where btrim(x) <> '') else search_terms end,
      enabled      = coalesce((p_family ->> 'enabled')::boolean, enabled),
      sort_order   = coalesce((p_family ->> 'sort_order')::int, sort_order)
    where id = (p_family ->> 'id')::uuid
    returning * into v_row;
    if not found then
      raise exception 'Role family not found' using errcode = 'P0002';
    end if;
    return v_row;
  end if;

  if coalesce(btrim(p_family ->> 'name'), '') = '' then
    raise exception 'Name is required' using errcode = '22023';
  end if;

  insert into public.role_families (name, job_titles, match_terms, search_terms, enabled, sort_order)
  values (
    btrim(p_family ->> 'name'),
    array(select btrim(x) from jsonb_array_elements_text(coalesce(p_family -> 'job_titles', '[]')) x where btrim(x) <> ''),
    array(select lower(btrim(x)) from jsonb_array_elements_text(coalesce(p_family -> 'match_terms', '[]')) x where btrim(x) <> ''),
    array(select btrim(x) from jsonb_array_elements_text(coalesce(p_family -> 'search_terms', '[]')) x where btrim(x) <> ''),
    coalesce((p_family ->> 'enabled')::boolean, true),
    coalesce((p_family ->> 'sort_order')::int, 100)
  )
  returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.admin_update_setting(p_key text, p_value jsonb)
returns public.app_settings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.app_settings;
  v_int int;
begin
  perform public.require_admin();

  if p_key in ('freshness_days', 'deadline_buffer_days', 'missing_runs_before_expiry', 'link_recheck_days', 'max_jobs_per_source') then
    if jsonb_typeof(p_value) <> 'number' then
      raise exception '% must be a whole number', p_key using errcode = '22023';
    end if;
    v_int := (p_value #>> '{}')::numeric::int;
    if (p_key = 'freshness_days' and v_int not between 1 and 90)
      or (p_key = 'deadline_buffer_days' and v_int not between 0 and 60)
      or (p_key = 'missing_runs_before_expiry' and v_int not between 1 and 10)
      or (p_key = 'link_recheck_days' and v_int not between 1 and 30)
      or (p_key = 'max_jobs_per_source' and v_int not between 10 and 5000) then
      raise exception '% is out of the allowed range', p_key using errcode = '22023';
    end if;
    p_value := to_jsonb(v_int);
  elsif p_key in ('link_check_enabled') then
    if jsonb_typeof(p_value) <> 'boolean' then
      raise exception '% must be true or false', p_key using errcode = '22023';
    end if;
  else
    raise exception 'Unknown setting "%"', p_key using errcode = '22023';
  end if;

  update public.app_settings set value = p_value, updated_by = auth.uid()
  where key = p_key
  returning * into v_row;
  if not found then
    raise exception 'Setting "%" is missing. Re-run the reference data migration.', p_key using errcode = 'P0002';
  end if;
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Users (invites themselves go through the invite-users Edge Function)
-- ---------------------------------------------------------------------------

create or replace function public.admin_set_user_role(p_user_id uuid, p_role text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.profiles;
begin
  perform public.require_admin();
  if p_role not in ('admin', 'fellow') then
    raise exception 'Role must be admin or fellow' using errcode = '22023';
  end if;
  select * into v_row from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
  if v_row.role = 'admin' and p_role <> 'admin'
     and (select count(*) from public.profiles where role = 'admin' and status = 'active' and id <> p_user_id) = 0 then
    raise exception 'You cannot remove the last active administrator' using errcode = '22023';
  end if;

  update public.profiles set role = p_role where id = p_user_id returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.admin_set_user_status(p_user_id uuid, p_status text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.profiles;
begin
  perform public.require_admin();
  if p_status not in ('active', 'disabled') then
    raise exception 'Status must be active or disabled' using errcode = '22023';
  end if;
  if p_user_id = auth.uid() and p_status = 'disabled' then
    raise exception 'You cannot disable your own account' using errcode = '22023';
  end if;
  select * into v_row from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
  if v_row.role = 'admin' and p_status = 'disabled'
     and (select count(*) from public.profiles where role = 'admin' and status = 'active' and id <> p_user_id) = 0 then
    raise exception 'You cannot disable the last active administrator' using errcode = '22023';
  end if;

  update public.profiles set status = p_status where id = p_user_id returning * into v_row;
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Discovery runs
-- ---------------------------------------------------------------------------

-- Queue a discovery run. The trigger-discovery Edge Function calls this with
-- the admin's session, then asks GitHub Actions to start the workflow. If the
-- dispatch never happens, the next scheduled run claims the queued row.
create or replace function public.admin_request_discovery_run()
returns public.discovery_runs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.discovery_runs;
begin
  perform public.require_admin();
  perform public._fail_stale_runs();

  if exists (select 1 from public.discovery_runs where status in ('queued', 'running')) then
    raise exception 'A discovery run is already queued or running. Wait for it to finish.' using errcode = '55000';
  end if;

  insert into public.discovery_runs (trigger, status, requested_by)
  values ('admin', 'queued', auth.uid())
  returning * into v_run;
  return v_run;
end;
$$;

-- Used by the Edge Function when GitHub rejects the dispatch request.
create or replace function public.admin_mark_run_dispatch_failed(p_run_id uuid, p_error text)
returns public.discovery_runs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.discovery_runs;
begin
  perform public.require_admin();
  update public.discovery_runs
  set status = 'failed', finished_at = now(), error = left(coalesce(p_error, 'Could not start the GitHub workflow'), 2000)
  where id = p_run_id and status = 'queued'
  returning * into v_run;
  return v_run;
end;
$$;

-- One call for the admin dashboard.
create or replace function public.admin_dashboard_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform public.require_admin();
  select jsonb_build_object(
    'jobs_by_status', coalesce((select jsonb_object_agg(status, n) from (
                         select status, count(*) as n from public.jobs group by status) s), '{}'::jsonb),
    'pending_flagged', (select count(*) from public.jobs where status = 'pending' and cardinality(review_flags) > 0),
    'live_on_board', (select count(*) from public.jobs
                      where status = 'published' and (deadline is null or deadline >= current_date)),
    'published_last_7_days', (select count(*) from public.jobs
                              where status = 'published' and published_at >= now() - interval '7 days'),
    'expired_last_7_days', (select count(*) from public.jobs
                            where status = 'expired' and closed_at >= now() - interval '7 days'),
    'enabled_sources', (select count(*) from public.sources where enabled),
    'fellows', (select count(*) from public.profiles where role = 'fellow' and status = 'active'),
    'admins', (select count(*) from public.profiles where role = 'admin' and status = 'active'),
    'last_run', (select to_jsonb(r) from public.discovery_runs r order by r.requested_at desc limit 1)
  ) into v_result;
  return v_result;
end;
$$;
