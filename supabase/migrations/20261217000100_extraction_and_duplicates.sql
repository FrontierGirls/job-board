-- Better extraction and duplicate detection (client request, 17 Dec 2026).
--
-- 1. Details read from the advert's own words by ingestion (frontier_ingest/extract.py): required years of
--    experience, mandatory qualifications, required languages, working hours, employment basis and pay with its
--    period, so a £600-a-day contract is stored and shown as a day rate, not an annualised salary.
--    Nothing is guessed: unknown stays NULL / 'unknown' / empty. Admin edits lock these like any other field.
-- 2. Duplicate detection across sources using employer aliases (priority employers), canonical application
--    links, employer job IDs in the link (Greenhouse, Lever, Ashby, Workday, ...), reference numbers in the
--    advert, titles, descriptions and locations.
--      certain  (same canonical link, same ATS job ID, or same employer + same reference number):
--               the new listing is linked to the existing role and never enters the review queue
--               (status 'rejected', closed_reason 'duplicate', hidden from admin lists; rows are kept).
--      possible (same employer, compatible location, similar title and/or description):
--               goes to review flagged 'possible_duplicate'; the portal shows both side by side.
-- 3. Fellows see the new public listing details through fellow_jobs (appended columns; security test).
--
-- Backward compatible: new columns are nullable or defaulted, functions keep their signatures, and existing
-- rows keep their status. Existing pending roles are only annotated (duplicate_match), never auto-rejected.

-- ---------------------------------------------------------------------------
-- Normalisation helpers (IMMUTABLE: two back generated columns)
-- ---------------------------------------------------------------------------

-- Application link without scheme, www., tracking parameters, fragment or trailing slash. Only query
-- parameters that identify a job are kept (e.g. gh_jid, jobId). Case is folded.
create or replace function public.canonical_job_url(p_url text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_url is null or btrim(p_url) !~* '^https?://' then null else
    rtrim(regexp_replace(split_part(split_part(lower(btrim(p_url)), '#', 1), '?', 1), '^https?://(www\.)?', ''), '/')
    || coalesce('?' || (
         select string_agg(kv, '&' order by kv)
         from unnest(string_to_array(split_part(split_part(lower(btrim(p_url)), '#', 1), '?', 2), '&')) kv
         where split_part(kv, '=', 1) in ('gh_jid', 'jobid', 'job_id', 'id', 'jk', 'vjk', 'jobreqid', 'reqid',
                                          'requisitionid', 'jid', 'vacancyid', 'vacancy_id', 'postingid', 'adid')
           and split_part(kv, '=', 2) <> ''), '')
  end;
$$;

-- Job identifiers that are unique to one advert: ATS job IDs found in the links ('greenhouse:123') and
-- reference numbers stated in the advert ('ref:R-12345', unique only within one employer).
create or replace function public.job_external_refs(p_apply_url text, p_source_url text, p_description text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  with links as (select lower(coalesce(p_apply_url, '') || ' ' || coalesce(p_source_url, '')) as u)
  select coalesce(array_agg(distinct r order by r), '{}')
  from (
    select pat.p || ':' || m[1] as r
    from links,
         (values
           ('greenhouse', '(?:greenhouse\.io/(?:[^/?#\s]+/)*jobs/|gh_jid=)(\d{5,})'),
           ('lever', 'jobs\.lever\.co/[^/?#\s]+/([0-9a-f]{8}-[0-9a-f-]{27})'),
           ('ashby', 'jobs\.ashbyhq\.com/[^/?#\s]+/([0-9a-f]{8}-[0-9a-f-]{27})'),
           ('smartrecruiters', 'smartrecruiters\.com/[^/?#\s]+/(\d{9,})'),
           ('workable', 'workable\.com/(?:[^/?#\s]+/)?j/([0-9a-z]{8,})'),
           ('reed', 'reed\.co\.uk/jobs/[^/?#\s]+/(\d{6,})')
         ) as pat(p, rx),
         lateral regexp_matches(links.u, pat.rx, 'g') as m
    union all
    select 'workday:' || m[1] || ':' || m[2]
    from links, lateral regexp_matches(links.u,
      '([a-z0-9-]+)\.(?:wd\d+\.)?myworkdayjobs\.com/\S*?_((?:r|jr|req)?-?\d{4,})(?=[/?#\s]|$)', 'g') as m
    union all
    select 'ref:' || upper(m[1])
    from regexp_matches(coalesce(left(p_description, 20000), ''),
      '(?:job|vacancy|requisition|req|role|position)\s*(?:id|ref(?:erence)?|no\.?|number|code)\s*[:#]?\s*([A-Za-z]{0,5}-?\d[A-Za-z0-9-]{2,20})',
      'gi') as m
  ) x
  where r is not null;
$$;

-- Company name without legal suffixes and punctuation ("Acme Group Ltd" -> "acme").
create or replace function public._company_key(p_company text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(regexp_replace(
    regexp_replace(lower(coalesce(p_company, '')),
      '\m(ltd|limited|plc|inc|llc|llp|lp|group|holdings|uk|the|co|company|corporation|corp|gmbh|bv|sa)\M', '', 'g'),
    '[^a-z0-9]+', '', 'g'), '');
$$;

-- Words of a text, for overlap scores. Titles keep two-letter words ("AI"); descriptions skip short words.
create or replace function public._word_set(p_text text, p_max_chars int, p_min_len int)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(distinct w), '{}')
  from regexp_split_to_table(lower(left(coalesce(p_text, ''), p_max_chars)), '[^a-z0-9+#]+') w
  where length(w) >= p_min_len
    and w not in ('and', 'the', 'for', 'with', 'you', 'our', 'are', 'will', 'your', 'this', 'that', 'from',
                  'have', 'job', 'role', 'remote', 'hybrid', 'london', 'uk', 'of', 'in', 'to', 'at', 'or', 'a');
$$;

-- Share of words two sets have in common (Jaccard index, 0 to 1).
create or replace function public._overlap(a text[], b text[])
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when cardinality(a) = 0 or cardinality(b) = 0 then 0 else round(
    (select count(*) from (select unnest(a) intersect select unnest(b)) i)::numeric
    / (select count(*) from (select unnest(a) union select unnest(b)) u), 2) end;
$$;

-- The employer a company name belongs to: a priority employer when the name is one of its names or aliases
-- ("Facebook" -> Meta), otherwise the company key itself.
create or replace function public._employer_key(p_company text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select public._company_key(e.name)
     from public.priority_employers e
     where public._company_key(p_company) is not null
       and public._company_key(p_company) in (select public._company_key(x) from unnest(e.aliases || e.name) x)
     order by e.name
     limit 1),
    public._company_key(p_company));
$$;

-- ---------------------------------------------------------------------------
-- New job columns
-- ---------------------------------------------------------------------------

alter table public.jobs
  add column experience_min_years int check (experience_min_years between 0 and 40),
  add column experience_max_years int check (experience_max_years between 0 and 40),
  add column qualifications text[] not null default '{}',
  add column languages text[] not null default '{}',
  add column working_hours text not null default 'unknown'
    check (working_hours in ('full_time', 'part_time', 'unknown')),
  add column employment_basis text not null default 'unknown'
    check (employment_basis in ('permanent', 'fixed_term', 'contract', 'temporary', 'freelance', 'unknown')),
  add column pay_min numeric(12, 2) check (pay_min > 0),
  add column pay_max numeric(12, 2) check (pay_max > 0),
  add column pay_currency text check (pay_currency ~ '^[A-Z]{3}$'),
  add column pay_period text not null default 'unknown'
    check (pay_period in ('year', 'month', 'week', 'day', 'hour', 'unknown')),
  add column canonical_apply_url text generated always as (public.canonical_job_url(apply_url)) stored,
  add column external_refs text[] generated always as (public.job_external_refs(apply_url, source_url, description)) stored,
  -- Internal: why this role was matched to another ({job_id, certainty, score, reasons, ...}); never shown to Fellows.
  add column duplicate_match jsonb not null default '{}'::jsonb,
  -- How the fit score was made up (scoring.py): admin-only, never in fellow_jobs.
  add column fit_breakdown jsonb not null default '{}'::jsonb;

create index jobs_canonical_apply_url_idx on public.jobs (canonical_apply_url);
create index jobs_external_refs_idx on public.jobs using gin (external_refs);

comment on column public.jobs.pay_period is
  'Period the pay figures are for, as the advert states it (a day rate stays per day). unknown when not stated.';
comment on column public.jobs.duplicate_match is
  'Internal duplicate detection result: {job_id, certainty (certain|possible), score, reasons[]}. Admin only.';

-- ---------------------------------------------------------------------------
-- Duplicate matching
-- ---------------------------------------------------------------------------

-- The best existing role this job duplicates, or NULL. Certain matches may be any earlier role that is not
-- itself a linked duplicate (so a role an admin rejected is not re-queued from another board). Possible
-- matches are only live roles (pending or published) from the same employer in a compatible location.
create or replace function public._match_duplicate(p_job_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  j          public.jobs;
  c          public.jobs;
  v_key      text;
  v_title    text[];
  v_desc     text[];
  v_reasons  text[];
  v_tsim     numeric;
  v_dsim     numeric;
  v_same_emp boolean;
  v_loc_ok   boolean;
  v_certain  boolean;
  v_score    numeric;
  v_best     jsonb;
begin
  select * into j from public.jobs where id = p_job_id;
  if not found then
    return null;
  end if;
  v_key   := public._employer_key(j.company);
  v_title := public._word_set(j.title, 300, 2);
  v_desc  := public._word_set(j.description, 4000, 4);

  for c in
    select o.* from public.jobs o
    where o.id <> j.id
      and o.closed_reason is distinct from 'duplicate'
      and (
        (j.canonical_apply_url is not null and o.canonical_apply_url = j.canonical_apply_url)
        or (cardinality(j.external_refs) > 0 and o.external_refs && j.external_refs)
        or (v_key is not null and o.status in ('pending', 'published') and public._employer_key(o.company) = v_key)
      )
    order by o.first_seen_at
  loop
    v_reasons  := '{}';
    v_same_emp := v_key is not null and public._employer_key(c.company) = v_key;
    if v_same_emp then
      v_reasons := array_append(v_reasons, 'same_employer');
    end if;
    if j.canonical_apply_url is not null and c.canonical_apply_url = j.canonical_apply_url then
      v_reasons := array_append(v_reasons, 'same_application_link');
    end if;
    if exists (select 1 from unnest(j.external_refs) r where r not like 'ref:%' and r = any (c.external_refs)) then
      v_reasons := array_append(v_reasons, 'same_employer_job_id');
    end if;
    if v_same_emp and exists (select 1 from unnest(j.external_refs) r where r like 'ref:%' and r = any (c.external_refs)) then
      v_reasons := array_append(v_reasons, 'same_reference_number');
    end if;

    v_tsim := public._overlap(v_title, public._word_set(c.title, 300, 2));
    v_dsim := public._overlap(v_desc, public._word_set(c.description, 4000, 4));
    v_loc_ok := j.region = c.region or j.region = 'unknown' or c.region = 'unknown'
                or (j.workplace_type = 'remote' and c.workplace_type = 'remote');
    if v_tsim = 1 then
      v_reasons := array_append(v_reasons, 'same_title');
    elsif v_tsim >= 0.5 then
      v_reasons := array_append(v_reasons, 'similar_title');
    end if;
    if v_dsim >= 0.5 then
      v_reasons := array_append(v_reasons, 'similar_description');
    end if;
    v_reasons := array_append(v_reasons, case when j.region = c.region then 'same_location'
                                              when v_loc_ok then 'location_unclear'
                                              else 'different_location' end);

    v_certain := 'same_application_link' = any (v_reasons) or 'same_employer_job_id' = any (v_reasons)
                 or 'same_reference_number' = any (v_reasons);
    if not v_certain and not (
         v_same_emp and v_loc_ok and c.status in ('pending', 'published')
         and (v_tsim >= 0.75 or (v_tsim >= 0.5 and v_dsim >= 0.5) or v_dsim >= 0.85)) then
      continue;
    end if;

    v_score := case when v_certain then 1 else round((v_tsim + greatest(v_dsim, v_tsim * 0.5)) / 2, 2) end;
    if v_best is null
       or (v_certain and v_best ->> 'certainty' <> 'certain')
       or ((v_certain or v_best ->> 'certainty' <> 'certain') and v_score > (v_best ->> 'score')::numeric) then
      v_best := jsonb_build_object(
        'job_id', c.id,
        'certainty', case when v_certain then 'certain' else 'possible' end,
        'score', v_score,
        'title_similarity', v_tsim,
        'description_similarity', v_dsim,
        'reasons', to_jsonb(v_reasons),
        'checked_at', now());
    end if;
  end loop;
  return v_best;
end;
$$;

-- Kept for callers from earlier migrations (admin_create_job): the matched role's id, or NULL.
create or replace function public._find_possible_duplicate(p_job_id uuid, p_fingerprint text, p_source_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select (public._match_duplicate(p_job_id) ->> 'job_id')::uuid;
$$;

-- ---------------------------------------------------------------------------
-- Ingestion and admin edits with the new fields
-- ---------------------------------------------------------------------------

-- Insert new jobs as pending (or linked as a certain duplicate); refresh existing ones without touching admin
-- decisions or admin-edited fields. Same contract as 20261214000400, plus the extracted fields and duplicates.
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
  v_match     jsonb;
  v_linked    int := 0;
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
          review_flags, fit_score, fit_breakdown, link_status, link_http_status, link_checked_at, employer_verified_hint,
          raw, first_seen_at, last_seen_at, last_seen_run_id,
          experience_min_years, experience_max_years, qualifications, languages, working_hours, employment_basis,
          pay_min, pay_max, pay_currency, pay_period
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
          case when jsonb_typeof(v -> 'fit_breakdown') = 'object' then v -> 'fit_breakdown' else '{}'::jsonb end,
          coalesce(nullif(v ->> 'link_status', ''), 'unchecked'),
          nullif(v ->> 'link_http_status', '')::int,
          nullif(v ->> 'link_checked_at', '')::timestamptz,
          nullif(v ->> 'employer_verified_hint', ''),
          v -> 'raw',
          now(), now(), p_run_id,
          nullif(v ->> 'experience_min_years', '')::int,
          nullif(v ->> 'experience_max_years', '')::int,
          coalesce(array(select jsonb_array_elements_text(coalesce(v -> 'qualifications', '[]'::jsonb))), '{}'),
          coalesce(array(select jsonb_array_elements_text(coalesce(v -> 'languages', '[]'::jsonb))), '{}'),
          coalesce(nullif(v ->> 'working_hours', ''), 'unknown'),
          coalesce(nullif(v ->> 'employment_basis', ''), 'unknown'),
          nullif(v ->> 'pay_min', '')::numeric,
          nullif(v ->> 'pay_max', '')::numeric,
          nullif(v ->> 'pay_currency', ''),
          coalesce(nullif(v ->> 'pay_period', ''), 'unknown')
        )
        returning * into v_job;

        v_match := public._match_duplicate(v_job.id);
        if v_match ->> 'certainty' = 'certain' then
          -- The same advert from another board: linked to the existing role, never queued for review.
          update public.jobs
          set status = 'rejected', closed_reason = 'duplicate', closed_at = now(), hidden_at = now(),
              possible_duplicate_of = (v_match ->> 'job_id')::uuid, duplicate_match = v_match,
              review_flags = array(select distinct f from unnest(review_flags || array['duplicate']) f)
          where id = v_job.id;
          perform public._log_job_event(v_job.id, 'discovered', null, 'rejected', null,
            'Same advert as an existing role: linked to it, not queued',
            jsonb_build_object('run_id', p_run_id, 'duplicate_of', v_match ->> 'job_id'));
          v_linked := v_linked + 1;
        else
          if v_match is not null then
            update public.jobs
            set possible_duplicate_of = (v_match ->> 'job_id')::uuid, duplicate_match = v_match,
                review_flags = array(select distinct f from unnest(review_flags || array['possible_duplicate']) f)
            where id = v_job.id;
            v_dups := v_dups + 1;
          end if;
          perform public._log_job_event(v_job.id, 'discovered', null, 'pending', null, null,
            jsonb_build_object('run_id', p_run_id));
          v_new := v_new + 1;
        end if;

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
          fit_breakdown     = case when jsonb_typeof(v -> 'fit_breakdown') = 'object' then v -> 'fit_breakdown' else j.fit_breakdown end,
          link_status       = coalesce(nullif(v ->> 'link_status', ''), j.link_status),
          link_http_status  = coalesce(nullif(v ->> 'link_http_status', '')::int, j.link_http_status),
          link_checked_at   = coalesce(nullif(v ->> 'link_checked_at', '')::timestamptz, j.link_checked_at),
          employer_verified_hint = coalesce(nullif(v ->> 'employer_verified_hint', ''), j.employer_verified_hint),
          experience_min_years = case when 'experience_min_years' = any (j.locked_fields) then j.experience_min_years
                                      else coalesce(nullif(v ->> 'experience_min_years', '')::int, j.experience_min_years) end,
          experience_max_years = case when 'experience_max_years' = any (j.locked_fields) then j.experience_max_years
                                      else coalesce(nullif(v ->> 'experience_max_years', '')::int, j.experience_max_years) end,
          qualifications    = case when 'qualifications' = any (j.locked_fields) or not (v ? 'qualifications') then j.qualifications
                                   else coalesce(array(select jsonb_array_elements_text(v -> 'qualifications')), '{}') end,
          languages         = case when 'languages' = any (j.locked_fields) or not (v ? 'languages') then j.languages
                                   else coalesce(array(select jsonb_array_elements_text(v -> 'languages')), '{}') end,
          working_hours     = case when 'working_hours' = any (j.locked_fields) then j.working_hours
                                   else coalesce(nullif(nullif(v ->> 'working_hours', ''), 'unknown'), j.working_hours) end,
          employment_basis  = case when 'employment_basis' = any (j.locked_fields) then j.employment_basis
                                   else coalesce(nullif(nullif(v ->> 'employment_basis', ''), 'unknown'), j.employment_basis) end,
          pay_min           = case when j.locked_fields && array['salary', 'pay_min', 'pay_max', 'pay_currency', 'pay_period'] then j.pay_min
                                   when v ? 'pay_period' then nullif(v ->> 'pay_min', '')::numeric else j.pay_min end,
          pay_max           = case when j.locked_fields && array['salary', 'pay_min', 'pay_max', 'pay_currency', 'pay_period'] then j.pay_max
                                   when v ? 'pay_period' then nullif(v ->> 'pay_max', '')::numeric else j.pay_max end,
          pay_currency      = case when j.locked_fields && array['salary', 'pay_min', 'pay_max', 'pay_currency', 'pay_period'] then j.pay_currency
                                   when v ? 'pay_period' then nullif(v ->> 'pay_currency', '') else j.pay_currency end,
          pay_period        = case when j.locked_fields && array['salary', 'pay_min', 'pay_max', 'pay_currency', 'pay_period'] then j.pay_period
                                   when v ? 'pay_period' then coalesce(nullif(v ->> 'pay_period', ''), 'unknown') else j.pay_period end,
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
                                  (f = 'uk_eligibility_from_advert' and 'uk_eligibility' = any (j.locked_fields)) or
                                  (f in ('pay_period_inferred', 'pay_period_unclear')
                                     and (j.locked_fields && array['salary', 'pay_min', 'pay_max', 'pay_currency', 'pay_period'])) or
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
    'possible_duplicates', v_dups, 'duplicates_linked', v_linked, 'errors', v_errors,
    'error_samples', to_jsonb(v_samples));
end;
$$;

-- Admins can also correct the extracted details. Same contract as 20261214000300; edited fields are locked.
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
    'uk_eligibility', 'eligibility_notes', 'sponsorship', 'internal_notes',
    'experience_min_years', 'experience_max_years', 'qualifications', 'languages', 'working_hours',
    'employment_basis', 'pay_min', 'pay_max', 'pay_currency', 'pay_period'];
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

  if p_changes ? 'pay_period' and coalesce(p_changes ->> 'pay_period', 'unknown')
       not in ('year', 'month', 'week', 'day', 'hour', 'unknown') then
    raise exception 'Pay period must be year, month, week, day, hour or unknown' using errcode = '22023';
  end if;
  if (p_changes ? 'qualifications' and jsonb_typeof(p_changes -> 'qualifications') not in ('array', 'null'))
     or (p_changes ? 'languages' and jsonb_typeof(p_changes -> 'languages') not in ('array', 'null')) then
    raise exception 'Qualifications and languages must be lists' using errcode = '22023';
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
    internal_notes    = case when p_changes ? 'internal_notes' then nullif(btrim(p_changes ->> 'internal_notes'), '') else j.internal_notes end,
    experience_min_years = case when p_changes ? 'experience_min_years' then nullif(p_changes ->> 'experience_min_years', '')::int else j.experience_min_years end,
    experience_max_years = case when p_changes ? 'experience_max_years' then nullif(p_changes ->> 'experience_max_years', '')::int else j.experience_max_years end,
    qualifications    = case when p_changes ? 'qualifications' then coalesce(array(
                          select distinct btrim(x) from jsonb_array_elements_text(coalesce(p_changes -> 'qualifications', '[]'::jsonb)) x
                          where btrim(x) <> '' order by 1), '{}') else j.qualifications end,
    languages         = case when p_changes ? 'languages' then coalesce(array(
                          select distinct btrim(x) from jsonb_array_elements_text(coalesce(p_changes -> 'languages', '[]'::jsonb)) x
                          where btrim(x) <> '' order by 1), '{}') else j.languages end,
    working_hours     = case when p_changes ? 'working_hours' then coalesce(nullif(p_changes ->> 'working_hours', ''), 'unknown') else j.working_hours end,
    employment_basis  = case when p_changes ? 'employment_basis' then coalesce(nullif(p_changes ->> 'employment_basis', ''), 'unknown') else j.employment_basis end,
    pay_min           = case when p_changes ? 'pay_min' then nullif(p_changes ->> 'pay_min', '')::numeric else j.pay_min end,
    pay_max           = case when p_changes ? 'pay_max' then nullif(p_changes ->> 'pay_max', '')::numeric else j.pay_max end,
    pay_currency      = case when p_changes ? 'pay_currency' then nullif(upper(btrim(p_changes ->> 'pay_currency')), '') else j.pay_currency end,
    pay_period        = case when p_changes ? 'pay_period' then coalesce(nullif(p_changes ->> 'pay_period', ''), 'unknown') else j.pay_period end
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
        (f = 'uk_eligibility_from_advert' and 'uk_eligibility' = any (v_lock)) or
        (f in ('pay_period_inferred', 'pay_period_unclear') and v_lock && array['salary', 'pay_min', 'pay_max', 'pay_currency', 'pay_period']) or
        (f in ('link_unverified', 'link_broken') and 'apply_url' = any (v_lock))
      ))
  where j.id = p_job_id
  returning * into v_new;

  perform public._log_job_event(p_job_id, 'edited', v_old.status, v_new.status, auth.uid(), null,
    jsonb_build_object('changes', v_diff));
  return v_new;
end;
$$;
-- ---------------------------------------------------------------------------
-- Admin: compare a flagged role with the one it may duplicate, and decide
-- ---------------------------------------------------------------------------

create or replace function public._duplicate_card(p_job public.jobs)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_job.id, 'title', p_job.title, 'company', p_job.company, 'location', p_job.location,
    'region', p_job.region, 'workplace_type', p_job.workplace_type, 'opportunity_type', p_job.opportunity_type,
    'salary', p_job.salary, 'apply_url', p_job.apply_url, 'canonical_apply_url', p_job.canonical_apply_url,
    'external_refs', to_jsonb(p_job.external_refs), 'posted_at', p_job.posted_at,
    'first_seen_at', p_job.first_seen_at, 'deadline', p_job.deadline, 'status', p_job.status,
    'source', (select s.name from public.sources s where s.id = p_job.source_id),
    'description', left(p_job.description, 1500));
$$;

-- Both roles side by side, why they were matched, and other listings already linked to the role as duplicates.
create or replace function public.admin_duplicate_details(p_job_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_job      public.jobs;
  v_existing public.jobs;
  v_match    jsonb;
begin
  perform public.require_admin();
  select * into v_job from public.jobs where id = p_job_id;
  if not found then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;

  if v_job.possible_duplicate_of is not null
     and v_job.duplicate_match ->> 'job_id' = v_job.possible_duplicate_of::text then
    v_match := v_job.duplicate_match;
  elsif v_job.possible_duplicate_of is not null then
    v_match := coalesce(public._match_duplicate(v_job.id), '{}'::jsonb)
               || jsonb_build_object('job_id', v_job.possible_duplicate_of);
  end if;
  if v_match is not null then
    select * into v_existing from public.jobs where id = (v_match ->> 'job_id')::uuid;
  end if;

  return jsonb_build_object(
    'match', v_match,
    'job', public._duplicate_card(v_job),
    'existing', case when v_existing.id is null then null else public._duplicate_card(v_existing) end,
    'linked', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', d.id, 'source', s.name, 'apply_url', d.apply_url, 'first_seen_at', d.first_seen_at,
               'reasons', d.duplicate_match -> 'reasons') order by d.first_seen_at)
      from public.jobs d join public.sources s on s.id = d.source_id
      where d.possible_duplicate_of = v_job.id and d.closed_reason = 'duplicate'), '[]'::jsonb));
end;
$$;

-- An admin's decision on a role flagged as a possible duplicate.
--   p_is_duplicate = true:  the role is rejected, linked to the existing role and hidden from the lists.
--   p_is_duplicate = false: the flag is cleared and remembered, so the pair is not flagged again.
create or replace function public.admin_resolve_duplicate(p_job_id uuid, p_is_duplicate boolean, p_note text default null)
returns public.jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.jobs;
begin
  perform public.require_admin();
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  if v_job.possible_duplicate_of is null then
    raise exception 'This role is not flagged as a possible duplicate' using errcode = '22023';
  end if;

  if p_is_duplicate then
    if v_job.status <> 'pending' then
      raise exception 'Only roles waiting for review can be marked as duplicates' using errcode = '22023';
    end if;
    update public.jobs
    set status = 'rejected', closed_reason = 'duplicate', closed_at = now(), hidden_at = now(),
        hidden_by = auth.uid(), reviewed_at = now(), reviewed_by = auth.uid(),
        review_flags = array(select distinct f from unnest(array_remove(review_flags, 'possible_duplicate') || array['duplicate']) f),
        duplicate_match = duplicate_match || jsonb_build_object('confirmed_by', auth.uid(), 'confirmed_at', now())
    where id = p_job_id
    returning * into v_job;
    perform public._log_job_event(p_job_id, 'rejected', 'pending', 'rejected', auth.uid(),
      coalesce(nullif(btrim(p_note), ''), 'Duplicate of an existing role'),
      jsonb_build_object('duplicate_of', v_job.possible_duplicate_of));
  else
    update public.jobs
    set possible_duplicate_of = null,
        review_flags = array_remove(review_flags, 'possible_duplicate'),
        duplicate_match = duplicate_match || jsonb_build_object('dismissed_by', auth.uid(), 'dismissed_at', now(),
                                                                'dismissed_job_id', v_job.possible_duplicate_of)
    where id = p_job_id
    returning * into v_job;
    perform public._log_job_event(p_job_id, 'edited', v_job.status, v_job.status, auth.uid(),
      coalesce(nullif(btrim(p_note), ''), 'Not a duplicate'),
      jsonb_build_object('not_duplicate_of', v_job.duplicate_match ->> 'dismissed_job_id'));
  end if;
  return v_job;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fellow view: the new public listing details (appended; security test in security.test.mjs)
-- ---------------------------------------------------------------------------

create or replace view public.fellow_jobs
with (security_barrier = true)
as
select
  j.id,
  j.title,
  j.company,
  j.location,
  j.region,
  j.workplace_type,
  j.opportunity_type,
  j.seniority,
  j.role_family,
  j.description,
  j.salary,
  j.apply_url,
  j.posted_at,
  j.deadline,
  j.eligibility_notes,
  j.sponsorship,
  coalesce(j.attribution, s.attribution, s.name) as source_attribution,
  j.published_at,
  row_number() over (order by j.fit_score desc nulls last, j.published_at desc nulls last, j.id)::integer
    as relevance_rank,
  j.experience_min_years,
  j.experience_max_years,
  j.qualifications,
  j.languages,
  j.working_hours,
  j.employment_basis,
  j.pay_min,
  j.pay_max,
  j.pay_currency,
  j.pay_period
from public.jobs j
join public.sources s on s.id = j.source_id
where j.status = 'published'
  and (j.deadline is null or j.deadline >= current_date)
  and public.is_active_member();

revoke all on public.fellow_jobs from anon, authenticated;
grant select on public.fellow_jobs to authenticated;

-- ---------------------------------------------------------------------------
-- Existing roles waiting for review: annotate possible duplicates (statuses are not changed)
-- ---------------------------------------------------------------------------

do $$
declare
  r record;
  m jsonb;
begin
  for r in select id from public.jobs where status = 'pending' order by first_seen_at, id loop
    m := public._match_duplicate(r.id);
    if m is not null and not exists (
         select 1 from public.jobs o where o.id = (m ->> 'job_id')::uuid and o.possible_duplicate_of = r.id) then
      update public.jobs
      set duplicate_match = m, possible_duplicate_of = (m ->> 'job_id')::uuid,
          review_flags = array(select distinct f from unnest(review_flags || array['possible_duplicate']) f)
      where id = r.id;
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

revoke execute on function public.canonical_job_url(text) from public, anon, authenticated;
revoke execute on function public.job_external_refs(text, text, text) from public, anon, authenticated;
revoke execute on function public._company_key(text) from public, anon, authenticated;
revoke execute on function public._word_set(text, int, int) from public, anon, authenticated;
revoke execute on function public._overlap(text[], text[]) from public, anon, authenticated;
revoke execute on function public._employer_key(text) from public, anon, authenticated;
revoke execute on function public._match_duplicate(uuid) from public, anon, authenticated;
revoke execute on function public._duplicate_card(public.jobs) from public, anon, authenticated;
revoke execute on function public.admin_duplicate_details(uuid) from public, anon, authenticated;
revoke execute on function public.admin_resolve_duplicate(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.admin_duplicate_details(uuid) to authenticated;
grant execute on function public.admin_resolve_duplicate(uuid, boolean, text) to authenticated;
