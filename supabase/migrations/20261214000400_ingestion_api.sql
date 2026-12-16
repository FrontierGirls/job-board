-- Frontier Job Board: ingestion API (service_role only)
--
-- Called by the Python ingestion engine (ingestion/frontier_ingest) running in
-- GitHub Actions with the Supabase service_role / secret key. Browser clients
-- cannot execute these functions (see grants at the bottom of this file).
--
-- Guarantees
--   * New jobs always enter 'pending'. Ingestion never publishes.
--   * Rediscovery never changes an admin decision (published / rejected /
--     archived) and never overwrites fields an admin has edited (locked_fields).
--   * A failed or empty source fetch never expires anything.

create or replace function public._expire_job(p_job_id uuid, p_reason text, p_details jsonb default '{}'::jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from text;
begin
  select status into v_from from public.jobs where id = p_job_id for update;
  if v_from is null or v_from not in ('pending', 'published') then
    return false;
  end if;
  update public.jobs
  set status = 'expired', closed_reason = p_reason, closed_at = now()
  where id = p_job_id;
  perform public._log_job_event(p_job_id, 'expired', v_from, 'expired', null, null,
    coalesce(p_details, '{}'::jsonb) || jsonb_build_object('reason', p_reason));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Run bookkeeping
-- ---------------------------------------------------------------------------

-- Start a run. If p_run_id names a queued admin request, that row is used;
-- otherwise the oldest queued request is claimed; otherwise a new row is made.
create or replace function public.ingest_start_run(
  p_run_id uuid default null, p_trigger text default 'manual', p_github_run_url text default null
)
returns public.discovery_runs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.discovery_runs;
begin
  perform public._fail_stale_runs();

  if p_run_id is not null then
    update public.discovery_runs
    set status = 'running', started_at = now(), github_run_url = coalesce(p_github_run_url, github_run_url)
    where id = p_run_id and status = 'queued'
    returning * into v_run;
    if found then
      return v_run;
    end if;
  end if;

  update public.discovery_runs
  set status = 'running', started_at = now(), github_run_url = coalesce(p_github_run_url, github_run_url)
  where id = (
    select id from public.discovery_runs where status = 'queued'
    order by requested_at limit 1 for update skip locked)
  returning * into v_run;
  if found then
    return v_run;
  end if;

  insert into public.discovery_runs (trigger, status, started_at, github_run_url)
  values (
    case when p_trigger in ('admin', 'schedule', 'manual') then p_trigger else 'manual' end,
    'running', now(), p_github_run_url)
  returning * into v_run;
  return v_run;
end;
$$;

create or replace function public.ingest_record_source_result(
  p_run_id uuid, p_source_id uuid, p_status text, p_counts jsonb, p_error text default null, p_duration_ms int default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.discovery_run_sources (run_id, source_id, status, counts, error, duration_ms)
  values (p_run_id, p_source_id, p_status, coalesce(p_counts, '{}'::jsonb), left(p_error, 4000), p_duration_ms)
  on conflict (run_id, source_id) do update
    set status = excluded.status, counts = excluded.counts, error = excluded.error, duration_ms = excluded.duration_ms;

  update public.sources
  set last_run_at = now(), last_run_status = p_status, last_error = left(p_error, 4000)
  where id = p_source_id;
end;
$$;

create or replace function public.ingest_finish_run(p_run_id uuid, p_status text, p_stats jsonb, p_error text default null)
returns public.discovery_runs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run public.discovery_runs;
begin
  if p_status not in ('completed', 'partial_failure', 'failed') then
    raise exception 'Invalid final status %', p_status using errcode = '22023';
  end if;
  update public.discovery_runs
  set status = p_status,
      finished_at = now(),
      duration_seconds = greatest(0, extract(epoch from (now() - coalesce(started_at, requested_at)))::int),
      stats = coalesce(p_stats, '{}'::jsonb),
      error = left(p_error, 8000)
  where id = p_run_id
  returning * into v_run;
  return v_run;
end;
$$;

-- ---------------------------------------------------------------------------
-- Jobs
-- ---------------------------------------------------------------------------

-- Insert new jobs as pending; refresh existing ones without touching admin
-- decisions or admin-edited fields. p_jobs is a JSON array of normalised jobs
-- (see ingestion/frontier_ingest/models.py for the shape).
create or replace function public.ingest_upsert_jobs(p_run_id uuid, p_source_id uuid, p_jobs jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v           jsonb;
  v_existing  public.jobs;
  v_job       public.jobs;
  v_dup       uuid;
  v_flags     text[];
  v_new       int := 0;
  v_updated   int := 0;
  v_reopened  int := 0;
  v_dups      int := 0;
  v_errors    int := 0;
  v_samples   text[] := '{}';
begin
  if p_jobs is null or jsonb_typeof(p_jobs) <> 'array' then
    raise exception 'p_jobs must be a JSON array' using errcode = '22023';
  end if;

  for v in select value from jsonb_array_elements(p_jobs) loop
    begin
      if coalesce(v ->> 'source_job_id', '') = '' then
        raise exception 'missing source_job_id';
      end if;

      v_flags := array(select jsonb_array_elements_text(coalesce(v -> 'review_flags', '[]'::jsonb)));

      select * into v_existing from public.jobs
      where source_id = p_source_id and source_job_id = v ->> 'source_job_id'
      for update;

      if not found then
        insert into public.jobs (
          source_id, source_job_id, title, company, location, region, workplace_type, opportunity_type,
          seniority, role_family, description, salary, apply_url, source_url, posted_at, source_updated_at,
          deadline, deadline_source, uk_eligibility, eligibility_notes, sponsorship, attribution,
          review_flags, fit_score, link_status, link_http_status, link_checked_at, employer_verified_hint,
          raw, first_seen_at, last_seen_at, last_seen_run_id
        ) values (
          p_source_id,
          v ->> 'source_job_id',
          btrim(v ->> 'title'),
          nullif(btrim(v ->> 'company'), ''),
          nullif(btrim(v ->> 'location'), ''),
          coalesce(nullif(v ->> 'region', ''), 'unknown'),
          coalesce(nullif(v ->> 'workplace_type', ''), 'unknown'),
          coalesce(nullif(v ->> 'opportunity_type', ''), 'job'),
          coalesce(nullif(v ->> 'seniority', ''), 'unknown'),
          nullif(v ->> 'role_family', ''),
          nullif(v ->> 'description', ''),
          nullif(v ->> 'salary', ''),
          v ->> 'apply_url',
          nullif(v ->> 'source_url', ''),
          nullif(v ->> 'posted_at', '')::timestamptz,
          nullif(v ->> 'source_updated_at', '')::timestamptz,
          nullif(v ->> 'deadline', '')::date,
          nullif(v ->> 'deadline_source', ''),
          coalesce(nullif(v ->> 'uk_eligibility', ''), 'unknown'),
          nullif(v ->> 'eligibility_notes', ''),
          coalesce(nullif(v ->> 'sponsorship', ''), 'unknown'),
          nullif(v ->> 'attribution', ''),
          v_flags,
          nullif(v ->> 'fit_score', '')::int,
          coalesce(nullif(v ->> 'link_status', ''), 'unchecked'),
          nullif(v ->> 'link_http_status', '')::int,
          nullif(v ->> 'link_checked_at', '')::timestamptz,
          nullif(v ->> 'employer_verified_hint', ''),
          v -> 'raw',
          now(), now(), p_run_id
        )
        returning * into v_job;

        v_dup := public._find_possible_duplicate(v_job.id, v_job.fingerprint, p_source_id);
        if v_dup is not null then
          update public.jobs
          set possible_duplicate_of = v_dup,
              review_flags = array(select distinct f from unnest(review_flags || array['possible_duplicate']) f)
          where id = v_job.id;
          v_dups := v_dups + 1;
        end if;

        perform public._log_job_event(v_job.id, 'discovered', null, 'pending', null, null,
          jsonb_build_object('run_id', p_run_id));
        v_new := v_new + 1;

      else
        update public.jobs j set
          title             = case when 'title' = any (j.locked_fields) then j.title else coalesce(nullif(btrim(v ->> 'title'), ''), j.title) end,
          company           = case when 'company' = any (j.locked_fields) then j.company else coalesce(nullif(btrim(v ->> 'company'), ''), j.company) end,
          location          = case when 'location' = any (j.locked_fields) then j.location else coalesce(nullif(btrim(v ->> 'location'), ''), j.location) end,
          region            = case when 'region' = any (j.locked_fields) then j.region else coalesce(nullif(v ->> 'region', ''), j.region) end,
          workplace_type    = case when 'workplace_type' = any (j.locked_fields) then j.workplace_type else coalesce(nullif(v ->> 'workplace_type', ''), j.workplace_type) end,
          opportunity_type  = case when 'opportunity_type' = any (j.locked_fields) then j.opportunity_type else coalesce(nullif(v ->> 'opportunity_type', ''), j.opportunity_type) end,
          seniority         = case when 'seniority' = any (j.locked_fields) then j.seniority else coalesce(nullif(v ->> 'seniority', ''), j.seniority) end,
          role_family       = case when 'role_family' = any (j.locked_fields) then j.role_family else coalesce(nullif(v ->> 'role_family', ''), j.role_family) end,
          description       = case when 'description' = any (j.locked_fields) then j.description else coalesce(nullif(v ->> 'description', ''), j.description) end,
          salary            = case when 'salary' = any (j.locked_fields) then j.salary else coalesce(nullif(v ->> 'salary', ''), j.salary) end,
          apply_url         = case when 'apply_url' = any (j.locked_fields) then j.apply_url else coalesce(nullif(v ->> 'apply_url', ''), j.apply_url) end,
          source_url        = coalesce(nullif(v ->> 'source_url', ''), j.source_url),
          posted_at         = case when 'posted_at' = any (j.locked_fields) then j.posted_at else coalesce(nullif(v ->> 'posted_at', '')::timestamptz, j.posted_at) end,
          source_updated_at = coalesce(nullif(v ->> 'source_updated_at', '')::timestamptz, j.source_updated_at),
          deadline          = case when 'deadline' = any (j.locked_fields) then j.deadline else coalesce(nullif(v ->> 'deadline', '')::date, j.deadline) end,
          deadline_source   = case when 'deadline' = any (j.locked_fields) then j.deadline_source
                                   when nullif(v ->> 'deadline', '') is not null then nullif(v ->> 'deadline_source', '')
                                   else j.deadline_source end,
          uk_eligibility    = case when 'uk_eligibility' = any (j.locked_fields) then j.uk_eligibility else coalesce(nullif(v ->> 'uk_eligibility', ''), j.uk_eligibility) end,
          eligibility_notes = case when 'eligibility_notes' = any (j.locked_fields) then j.eligibility_notes else coalesce(nullif(v ->> 'eligibility_notes', ''), j.eligibility_notes) end,
          sponsorship       = case when 'sponsorship' = any (j.locked_fields) then j.sponsorship else coalesce(nullif(v ->> 'sponsorship', ''), j.sponsorship) end,
          attribution       = coalesce(nullif(v ->> 'attribution', ''), j.attribution),
          fit_score         = coalesce(nullif(v ->> 'fit_score', '')::int, j.fit_score),
          link_status       = coalesce(nullif(v ->> 'link_status', ''), j.link_status),
          link_http_status  = coalesce(nullif(v ->> 'link_http_status', '')::int, j.link_http_status),
          link_checked_at   = coalesce(nullif(v ->> 'link_checked_at', '')::timestamptz, j.link_checked_at),
          employer_verified_hint = coalesce(nullif(v ->> 'employer_verified_hint', ''), j.employer_verified_hint),
          raw               = coalesce(v -> 'raw', j.raw),
          review_flags      = array(
                                select distinct f from unnest(
                                  v_flags || case when j.possible_duplicate_of is not null then array['possible_duplicate'] else '{}'::text[] end
                                ) f
                                where not (
                                  (f = 'unknown_posting_date'   and 'posted_at' = any (j.locked_fields)) or
                                  (f = 'unknown_deadline'       and 'deadline' = any (j.locked_fields)) or
                                  (f = 'uk_eligibility_unclear' and 'uk_eligibility' = any (j.locked_fields)) or
                                  (f = 'location_unclear'       and 'region' = any (j.locked_fields)) or
                                  (f in ('link_unverified', 'link_broken') and 'apply_url' = any (j.locked_fields))
                                )),
          last_seen_at      = now(),
          last_seen_run_id  = p_run_id,
          missed_runs       = 0,
          -- A job that was auto-expired because it vanished from the source (or
          -- its link broke) and is now listed again goes back to review. Admin
          -- decisions (rejected / archived / published) are never changed here.
          status            = case when j.status = 'expired' and j.closed_reason in ('missing_from_source', 'link_broken')
                                   then 'pending' else j.status end,
          closed_reason     = case when j.status = 'expired' and j.closed_reason in ('missing_from_source', 'link_broken')
                                   then null else j.closed_reason end,
          closed_at         = case when j.status = 'expired' and j.closed_reason in ('missing_from_source', 'link_broken')
                                   then null else j.closed_at end
        where j.id = v_existing.id
        returning * into v_job;

        if v_existing.status = 'expired' and v_job.status = 'pending' then
          perform public._log_job_event(v_job.id, 'reopened', 'expired', 'pending', null,
            'Listed by the source again', jsonb_build_object('run_id', p_run_id));
          v_reopened := v_reopened + 1;
        end if;
        v_updated := v_updated + 1;
      end if;

    exception when others then
      v_errors := v_errors + 1;
      if cardinality(v_samples) < 5 then
        v_samples := array_append(v_samples, coalesce(v ->> 'source_job_id', '?') || ': ' || sqlerrm);
      end if;
    end;
  end loop;

  return jsonb_build_object(
    'new', v_new, 'updated', v_updated, 'reopened', v_reopened,
    'possible_duplicates', v_dups, 'errors', v_errors, 'error_samples', to_jsonb(v_samples));
end;
$$;

-- Reconcile a source's full listing against stored jobs.
--   * Always: mark every listed job as seen in this run.
--   * Only when p_complete (the connector returns the employer's entire board,
--     e.g. Greenhouse / Lever / Ashby / SmartRecruiters) and the listing is not
--     empty: count a miss for live jobs that are no longer listed and expire
--     them after `missing_runs_before_expiry` consecutive misses.
-- Call it only after a SUCCESSFUL fetch. Search APIs (Adzuna, Reed) return
-- partial results, so absence there proves nothing: pass p_complete = false.
create or replace function public.ingest_reconcile_listing(
  p_run_id uuid, p_source_id uuid, p_seen_ids text[], p_complete boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_threshold int;
  v_touched   int := 0;
  v_missed    int := 0;
  v_expired   int := 0;
  r           record;
begin
  if p_seen_ids is null or cardinality(p_seen_ids) = 0 then
    return jsonb_build_object('touched', 0, 'missed', 0, 'expired', 0,
      'note', 'Empty listing: nothing reconciled, nothing expired');
  end if;

  update public.jobs
  set last_seen_at = now(), last_seen_run_id = p_run_id, missed_runs = 0
  where source_id = p_source_id
    and source_job_id = any (p_seen_ids)
    and last_seen_run_id is distinct from p_run_id;
  get diagnostics v_touched = row_count;

  if not coalesce(p_complete, false) then
    return jsonb_build_object('touched', v_touched, 'missed', 0, 'expired', 0);
  end if;

  select coalesce((value #>> '{}')::int, 2) into v_threshold
  from public.app_settings where key = 'missing_runs_before_expiry';
  v_threshold := coalesce(v_threshold, 2);

  update public.jobs
  set missed_runs = missed_runs + 1
  where source_id = p_source_id
    and status in ('pending', 'published')
    and not (source_job_id = any (p_seen_ids))
    and last_seen_run_id is distinct from p_run_id;
  get diagnostics v_missed = row_count;

  for r in
    select id, missed_runs from public.jobs
    where source_id = p_source_id
      and status in ('pending', 'published')
      and not (source_job_id = any (p_seen_ids))
      and missed_runs >= v_threshold
  loop
    if public._expire_job(r.id, 'missing_from_source',
         jsonb_build_object('run_id', p_run_id, 'missed_runs', r.missed_runs)) then
      v_expired := v_expired + 1;
    end if;
  end loop;

  return jsonb_build_object('touched', v_touched, 'missed', v_missed, 'expired', v_expired);
end;
$$;

-- Expire live jobs whose stated closing date has passed.
create or replace function public.ingest_expire_past_deadlines()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int := 0;
  r       record;
begin
  for r in
    select id, deadline from public.jobs
    where status in ('pending', 'published') and deadline is not null and deadline < current_date
  loop
    if public._expire_job(r.id, 'deadline_passed', jsonb_build_object('deadline', r.deadline)) then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

-- Record a link check. Only a definite "gone" answer (HTTP 404 / 410) with
-- p_expire_if_broken = true expires a job; timeouts, 403s and 5xx never do.
create or replace function public.ingest_record_link_check(
  p_job_id uuid, p_link_status text, p_http_status int default null, p_expire_if_broken boolean default false
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  if p_link_status not in ('ok', 'broken', 'error') then
    raise exception 'Invalid link status %', p_link_status using errcode = '22023';
  end if;

  update public.jobs j
  set link_status = p_link_status,
      link_http_status = p_http_status,
      link_checked_at = now(),
      review_flags = case
        when p_link_status = 'ok' then array(select f from unnest(j.review_flags) f where f not in ('link_unverified', 'link_broken'))
        when p_link_status = 'broken' then array(select distinct f from unnest(j.review_flags || array['link_broken']) f)
        else array(select distinct f from unnest(j.review_flags || array['link_unverified']) f)
      end
  where j.id = p_job_id
  returning status into v_status;

  if v_status is null then
    return null;
  end if;

  if p_link_status = 'broken' and coalesce(p_expire_if_broken, false) and p_http_status in (404, 410) then
    if public._expire_job(p_job_id, 'link_broken', jsonb_build_object('http_status', p_http_status)) then
      return 'expired';
    end if;
  end if;
  return v_status;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
-- Supabase grants EXECUTE on new functions to anon and authenticated by
-- default. Remove that everywhere, then grant only what each role needs.

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

-- Used by RLS policies and the fellow_jobs view, so callers need EXECUTE.
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_active_member() to authenticated;
grant execute on function public.job_fingerprint(text, text) to authenticated;

-- Fellow + admin API
grant execute on function public.get_job_filter_options() to authenticated;

-- Admin API (each function re-checks is_admin())
grant execute on function public.admin_approve_job(uuid, jsonb, text) to authenticated;
grant execute on function public.admin_reject_job(uuid, text) to authenticated;
grant execute on function public.admin_archive_job(uuid, text) to authenticated;
grant execute on function public.admin_restore_job(uuid, text) to authenticated;
grant execute on function public.admin_update_job(uuid, jsonb) to authenticated;
grant execute on function public.admin_create_job(jsonb) to authenticated;
grant execute on function public.admin_set_source_enabled(uuid, boolean, boolean) to authenticated;
grant execute on function public.admin_upsert_source(jsonb) to authenticated;
grant execute on function public.admin_upsert_role_family(jsonb) to authenticated;
grant execute on function public.admin_update_setting(text, jsonb) to authenticated;
grant execute on function public.admin_set_user_role(uuid, text) to authenticated;
grant execute on function public.admin_set_user_status(uuid, text) to authenticated;
grant execute on function public.admin_request_discovery_run() to authenticated;
grant execute on function public.admin_mark_run_dispatch_failed(uuid, text) to authenticated;
grant execute on function public.admin_dashboard_summary() to authenticated;

-- Future functions created by migrations are not executable by browser roles
-- until a migration grants it explicitly.
alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated;
