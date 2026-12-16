-- Priority Employer Discovery.
--
-- 1. public.priority_employers: the client's priority employers, with the names they trade under, their
--    official careers site, how each can be discovered and coverage results from discovery runs.
-- 2. jobs.priority_employer_id: set automatically (trigger) when a role's company is one of an enabled
--    priority employer's names, from ANY source. Exact match after normalising case, punctuation and
--    legal suffixes ("Deloitte LLP" = "Deloitte"); never a substring match ("Snap Surveys" is not "Snap").
--    Admin-only: public.fellow_jobs does not expose it.
-- 3. Ingestion: the Adzuna connector searches each enabled employer by Adzuna's documented `company`
--    parameter (and Reed by keyword with an exact employerName check, when a Reed key exists), then the
--    usual filters apply. ingest_record_priority_results() stores what each search actually returned.
-- 4. Adzuna call limits as settings; ingest_api_usage() sums recorded calls so runs stay inside them.
--
-- Nothing here publishes anything. New priority roles enter the review queue as 'pending' like any other.
-- Integration status starts 'untested' (or 'not_configured' with no automated method) and only becomes
-- 'operational' after a discovery run has actually searched the employer successfully.

-- ---------------------------------------------------------------------------
-- Name matching
-- ---------------------------------------------------------------------------

create or replace function public.normalise_employer_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(regexp_replace(
           btrim(regexp_replace(regexp_replace(lower(coalesce(p_name, '')), '&', ' and ', 'g'), '[^a-z0-9]+', ' ', 'g')),
           '( (ltd|limited|plc|llp|llc|inc|incorporated|corp|corporation|co|company|group|holdings|uk|gb))+$',
           '')), '');
$$;

comment on function public.normalise_employer_name(text) is
  'Lower case, & -> and, punctuation removed, trailing legal suffixes (Ltd, PLC, LLP, Inc, Group, UK...) removed. '
  'Mirrored by frontier_ingest.employers.normalise_employer_name; keep the two identical.';

-- ---------------------------------------------------------------------------
-- Registry
-- ---------------------------------------------------------------------------

create table public.priority_employers (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null unique check (btrim(name) <> '' and length(name) <= 120),
  aliases            text[] not null default '{}',     -- other names the employer advertises under
  match_keys         text[] not null default '{}',     -- normalised name + aliases (maintained by admin functions)
  careers_url        text check (careers_url is null or careers_url ~* '^https?://'),
  methods            text[] not null default '{}'
                       check (methods <@ array['adzuna', 'reed', 'direct', 'careers_alert', 'manual']),
  adzuna_company     text,      -- Adzuna's canonical company name, sent as the documented `company` parameter
  reed_keywords      text,      -- Reed keyword search; results kept only when employerName matches
  direct_status      text not null default 'unknown'
                       check (direct_status in ('available', 'permission_required', 'not_available', 'unknown')),
  direct_source_id   uuid references public.sources (id) on delete set null,
  alert_status       text not null default 'required'
                       check (alert_status in ('required', 'set_up', 'not_needed')),
  enabled            boolean not null default true,
  integration_status text not null default 'untested'
                       check (integration_status in ('untested', 'operational', 'no_results', 'failing',
                                                     'not_configured', 'budget_limited')),
  notes              text,
  last_checked_at    timestamptz,
  last_success_at    timestamptz,
  last_result        jsonb not null default '{}'::jsonb,  -- per provider: status, calls, found, matched, note
  last_found         int,     -- adverts the last searches returned for this employer (company verified)
  last_matched       int,     -- of those, how many passed the board's rules
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  updated_by         uuid references public.profiles (id) on delete set null
);

create trigger priority_employers_updated_at before update on public.priority_employers
  for each row execute function public.set_updated_at();

alter table public.priority_employers enable row level security;
revoke all on public.priority_employers from anon, authenticated;
grant select on public.priority_employers to authenticated;
grant all on public.priority_employers to service_role;
create policy "priority_employers: admins" on public.priority_employers
  for select to authenticated using ((select public.is_admin()));

alter table public.jobs add column priority_employer_id uuid references public.priority_employers (id) on delete set null;
create index jobs_priority_employer_idx on public.jobs (priority_employer_id) where priority_employer_id is not null;

create or replace function public._priority_employer_for(p_company text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id
  from public.priority_employers e
  where e.enabled
    and public.normalise_employer_name(p_company) = any (e.match_keys)
  order by e.name
  limit 1;
$$;

create or replace function public._jobs_set_priority_employer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.priority_employer_id := public._priority_employer_for(new.company);
  return new;
end;
$$;

create trigger jobs_priority_employer before insert or update of company on public.jobs
  for each row execute function public._jobs_set_priority_employer();

-- Re-tag existing roles after the registry changes. Returns the number of roles whose tag changed.
create or replace function public._retag_priority_jobs()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  update public.jobs j
  set priority_employer_id = public._priority_employer_for(j.company)
  where j.priority_employer_id is distinct from public._priority_employer_for(j.company);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public._priority_match_keys(p_name text, p_aliases text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(distinct k order by k), '{}')
  from (select public.normalise_employer_name(x) as k from unnest(array[p_name] || coalesce(p_aliases, '{}')) x) s
  where k is not null;
$$;

-- ---------------------------------------------------------------------------
-- Admin API
-- ---------------------------------------------------------------------------

-- Create or update a priority employer.
-- {"id"?, "name", "aliases": [...], "careers_url", "methods": [...], "adzuna_company", "reed_keywords",
--  "direct_status", "direct_source_key", "alert_status", "notes", "enabled"}
-- Changing how an employer is searched resets its integration status to 'untested' until a run tests it.
create or replace function public.admin_upsert_priority_employer(p_employer jsonb)
returns public.priority_employers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old      public.priority_employers;
  v_row      public.priority_employers;
  v_id       uuid;
  v_name     text := btrim(coalesce(p_employer ->> 'name', ''));
  v_aliases  text[];
  v_methods  text[];
  v_keys     text[];
  v_clash    text;
  v_url      text := nullif(btrim(coalesce(p_employer ->> 'careers_url', '')), '');
  v_adzuna   text := nullif(btrim(coalesce(p_employer ->> 'adzuna_company', '')), '');
  v_reed     text := nullif(btrim(coalesce(p_employer ->> 'reed_keywords', '')), '');
  v_direct   text := coalesce(nullif(p_employer ->> 'direct_status', ''), 'unknown');
  v_alert    text := coalesce(nullif(p_employer ->> 'alert_status', ''), 'required');
  v_src_key  text := nullif(btrim(coalesce(p_employer ->> 'direct_source_key', '')), '');
  v_src_id   uuid;
  v_status   text;
begin
  perform public.require_admin();

  if v_name = '' or length(v_name) > 120 then
    raise exception 'Give the employer a name (up to 120 characters)' using errcode = '22023';
  end if;
  if p_employer ? 'aliases' and jsonb_typeof(p_employer -> 'aliases') <> 'array' then
    raise exception 'Other names must be a list' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct btrim(a) order by btrim(a)), '{}') into v_aliases
  from jsonb_array_elements_text(coalesce(p_employer -> 'aliases', '[]'::jsonb)) a
  where btrim(a) <> '';
  if cardinality(v_aliases) > 20 then
    raise exception 'Up to 20 other names' using errcode = '22023';
  end if;
  if p_employer ? 'methods' and jsonb_typeof(p_employer -> 'methods') <> 'array' then
    raise exception 'Discovery methods must be a list' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct m order by m), '{}') into v_methods
  from jsonb_array_elements_text(coalesce(p_employer -> 'methods', '[]'::jsonb)) m;
  if not v_methods <@ array['adzuna', 'reed', 'direct', 'careers_alert', 'manual'] then
    raise exception 'Unknown discovery method. Use adzuna, reed, direct, careers_alert or manual.' using errcode = '22023';
  end if;
  if 'adzuna' = any (v_methods) and v_adzuna is null then
    raise exception 'Adzuna search needs the employer''s company name as Adzuna lists it' using errcode = '22023';
  end if;
  if v_url is not null and v_url !~* '^https?://' then
    raise exception 'The careers site must be a web address starting with https://' using errcode = '22023';
  end if;
  if v_direct not in ('available', 'permission_required', 'not_available', 'unknown') then
    raise exception 'Unknown direct integration status' using errcode = '22023';
  end if;
  if v_alert not in ('required', 'set_up', 'not_needed') then
    raise exception 'Unknown careers alert status' using errcode = '22023';
  end if;
  if v_src_key is not null then
    select id into v_src_id from public.sources where key = v_src_key and connector not in ('catalogue', 'manual');
    if v_src_id is null then
      raise exception 'No employer board called "%"', v_src_key using errcode = '22023';
    end if;
  end if;

  v_keys := public._priority_match_keys(v_name, v_aliases);
  v_id := nullif(p_employer ->> 'id', '')::uuid;
  select e.name into v_clash from public.priority_employers e
  where e.match_keys && v_keys and e.id is distinct from v_id
  limit 1;
  if v_clash is not null then
    raise exception 'One of these names already belongs to %', v_clash using errcode = '23505';
  end if;

  v_status := case
    when not (v_methods && array['adzuna', 'reed']) then 'not_configured'
    else 'untested'
  end;

  if v_id is null then
    insert into public.priority_employers (name, aliases, match_keys, careers_url, methods, adzuna_company,
                                           reed_keywords, direct_status, direct_source_id, alert_status,
                                           enabled, integration_status, notes, updated_by)
    values (v_name, v_aliases, v_keys, v_url, v_methods, v_adzuna, v_reed, v_direct, v_src_id, v_alert,
            coalesce((p_employer ->> 'enabled')::boolean, true), v_status,
            nullif(btrim(coalesce(p_employer ->> 'notes', '')), ''), auth.uid())
    returning * into v_row;
  else
    select * into v_old from public.priority_employers where id = v_id for update;
    if not found then
      raise exception 'Priority employer not found' using errcode = 'P0002';
    end if;
    update public.priority_employers set
      name = v_name, aliases = v_aliases, match_keys = v_keys, careers_url = v_url, methods = v_methods,
      adzuna_company = v_adzuna, reed_keywords = v_reed, direct_status = v_direct, direct_source_id = v_src_id,
      alert_status = v_alert,
      enabled = coalesce((p_employer ->> 'enabled')::boolean, v_old.enabled),
      notes = case when p_employer ? 'notes' then nullif(btrim(coalesce(p_employer ->> 'notes', '')), '') else v_old.notes end,
      integration_status = case
        when v_status = 'not_configured' then 'not_configured'
        when v_old.methods is distinct from v_methods or v_old.adzuna_company is distinct from v_adzuna
             or v_old.reed_keywords is distinct from v_reed or v_old.integration_status = 'not_configured'
          then 'untested'
        else v_old.integration_status
      end,
      updated_by = auth.uid()
    where id = v_id
    returning * into v_row;
  end if;

  perform public._retag_priority_jobs();
  return v_row;
end;
$$;

create or replace function public.admin_set_priority_employer_enabled(p_id uuid, p_enabled boolean)
returns public.priority_employers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.priority_employers;
begin
  perform public.require_admin();
  update public.priority_employers set enabled = coalesce(p_enabled, false), updated_by = auth.uid()
  where id = p_id
  returning * into v_row;
  if not found then
    raise exception 'Priority employer not found' using errcode = 'P0002';
  end if;
  perform public._retag_priority_jobs();
  return v_row;
end;
$$;

-- Roles currently tagged to each employer, by status.
create or replace function public.admin_priority_coverage()
returns table (employer_id uuid, pending int, published int, total int, latest_found_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
    select e.id,
           count(j.id) filter (where j.status = 'pending')::int,
           count(j.id) filter (where j.status = 'published')::int,
           count(j.id)::int,
           max(j.first_seen_at)
    from public.priority_employers e
    left join public.jobs j on j.priority_employer_id = e.id
    group by e.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ingestion API (service_role only)
-- ---------------------------------------------------------------------------

-- p_results: [{"employer_id", "provider": "adzuna"|"reed", "status": "ok"|"company_not_recognised"|"error"|
--               "budget_exhausted"|"not_configured", "calls", "found", "matched", "mismatched", "note"}]
create or replace function public.ingest_record_priority_results(p_run_id uuid, p_results jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item   jsonb;
  v_emp    public.priority_employers;
  v_result jsonb;
  v_count  int := 0;
  v_status text;
  v_prov   text;
begin
  if jsonb_typeof(p_results) <> 'array' then
    raise exception 'p_results must be an array' using errcode = '22023';
  end if;
  for v_item in select * from jsonb_array_elements(p_results) loop
    v_prov := v_item ->> 'provider';
    if v_prov not in ('adzuna', 'reed') then
      continue;
    end if;
    select * into v_emp from public.priority_employers
    where id = nullif(v_item ->> 'employer_id', '')::uuid for update;
    if not found then
      continue;
    end if;

    v_result := v_emp.last_result || jsonb_build_object(v_prov,
      jsonb_build_object(
        'status',     coalesce(v_item ->> 'status', 'error'),
        'calls',      coalesce((v_item ->> 'calls')::int, 0),
        'found',      coalesce((v_item ->> 'found')::int, 0),
        'matched',    coalesce((v_item ->> 'matched')::int, 0),
        'mismatched', coalesce((v_item ->> 'mismatched')::int, 0),
        'note',       left(v_item ->> 'note', 300),
        'run_id',     p_run_id,
        'checked_at', now()));

    -- Status from what the searches actually did; untested methods never count as operational.
    select case
      when bool_or(r.value ->> 'status' = 'ok' and coalesce((r.value ->> 'found')::int, 0) > 0) then 'operational'
      when bool_or(r.value ->> 'status' = 'ok') then 'no_results'
      when bool_and(r.value ->> 'status' in ('budget_exhausted', 'not_configured'))
           and bool_or(r.value ->> 'status' = 'budget_exhausted') then 'budget_limited'
      when bool_and(r.value ->> 'status' = 'not_configured') then 'not_configured'
      else 'failing'
    end into v_status
    from jsonb_each(v_result) r
    where r.key = any (v_emp.methods);

    update public.priority_employers set
      last_result = v_result,
      last_checked_at = now(),
      last_success_at = case when v_item ->> 'status' = 'ok' then now() else last_success_at end,
      last_found = (select sum(coalesce((r.value ->> 'found')::int, 0)) from jsonb_each(v_result) r
                    where r.key = any (v_emp.methods) and r.value ->> 'status' = 'ok'),
      last_matched = (select sum(coalesce((r.value ->> 'matched')::int, 0)) from jsonb_each(v_result) r
                      where r.key = any (v_emp.methods) and r.value ->> 'status' = 'ok'),
      integration_status = coalesce(v_status, integration_status)
    where id = v_emp.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- API calls recorded by discovery runs for one provider (counts.api_calls.<provider>), over the last
-- day, 7 days and 30 days. Used to keep runs inside the provider's limits.
create or replace function public.ingest_api_usage(p_provider text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'day',   coalesce(sum(n) filter (where created_at > now() - interval '1 day'), 0),
    'week',  coalesce(sum(n) filter (where created_at > now() - interval '7 days'), 0),
    'month', coalesce(sum(n) filter (where created_at > now() - interval '30 days'), 0))
  from (
    select created_at, coalesce((counts -> 'api_calls' ->> p_provider)::int, 0) as n
    from public.discovery_run_sources
    where created_at > now() - interval '30 days'
  ) s;
$$;

-- ---------------------------------------------------------------------------
-- Settings: Adzuna call limits (defaults are Adzuna's standard developer limits; check your plan)
-- ---------------------------------------------------------------------------

insert into public.app_settings (key, value, description) values
  ('adzuna_calls_per_run',   '60',   'Most Adzuna API calls one discovery run may make (priority employer and keyword searches together).'),
  ('adzuna_calls_per_day',   '250',  'Adzuna daily call limit for your API key (standard developer plan: 250).'),
  ('adzuna_calls_per_week',  '1000', 'Adzuna weekly call limit for your API key (standard developer plan: 1,000).'),
  ('adzuna_calls_per_month', '2500', 'Adzuna monthly call limit for your API key (standard developer plan: 2,500).')
on conflict (key) do nothing;

create or replace function public.admin_update_setting(p_key text, p_value jsonb)
returns public.app_settings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row     public.app_settings;
  v_int     int;
  v_allowed text[];
  v_items   text[];
  v_bad     text[];
begin
  perform public.require_admin();

  if p_key in ('freshness_days', 'deadline_buffer_days', 'missing_runs_before_expiry', 'link_recheck_days',
               'max_jobs_per_source', 'adzuna_calls_per_run', 'adzuna_calls_per_day', 'adzuna_calls_per_week',
               'adzuna_calls_per_month') then
    if jsonb_typeof(p_value) <> 'number' then
      raise exception '% must be a whole number', p_key using errcode = '22023';
    end if;
    v_int := (p_value #>> '{}')::numeric::int;
    if (p_key = 'freshness_days' and v_int not between 1 and 90)
      or (p_key = 'deadline_buffer_days' and v_int not between 0 and 60)
      or (p_key = 'missing_runs_before_expiry' and v_int not between 1 and 10)
      or (p_key = 'link_recheck_days' and v_int not between 1 and 30)
      or (p_key = 'max_jobs_per_source' and v_int not between 10 and 5000)
      or (p_key = 'adzuna_calls_per_run' and v_int not between 0 and 250)
      or (p_key in ('adzuna_calls_per_day', 'adzuna_calls_per_week', 'adzuna_calls_per_month')
          and v_int not between 0 and 1000000) then
      raise exception '% is out of the allowed range', p_key using errcode = '22023';
    end if;
    p_value := to_jsonb(v_int);
  elsif p_key in ('link_check_enabled') then
    if jsonb_typeof(p_value) <> 'boolean' then
      raise exception '% must be true or false', p_key using errcode = '22023';
    end if;
  elsif p_key in ('target_regions', 'opportunity_types') then
    v_allowed := case p_key
      when 'target_regions' then array['london', 'north_west', 'uk_remote', 'uk_other']
      else array['job', 'internship', 'placement', 'fellowship', 'contract', 'freelance', 'apprenticeship', 'graduate']
    end;
    if jsonb_typeof(p_value) <> 'array' then
      raise exception '% must be a list', p_key using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_array_elements(p_value) e where jsonb_typeof(e) <> 'string') then
      raise exception '% must be a list of names', p_key using errcode = '22023';
    end if;
    select array_agg(distinct x order by x) into v_items from jsonb_array_elements_text(p_value) x;
    if v_items is null then
      raise exception 'Choose at least one option for %', p_key using errcode = '22023';
    end if;
    select array_agg(x) into v_bad from unnest(v_items) x where not (x = any (v_allowed));
    if v_bad is not null then
      raise exception '% cannot include: %', p_key, array_to_string(v_bad, ', ') using errcode = '22023';
    end if;
    select to_jsonb(array_agg(a order by array_position(v_allowed, a))) into p_value
    from unnest(v_items) a;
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
-- Grants (invariant 5)
-- ---------------------------------------------------------------------------

revoke execute on function public.normalise_employer_name(text) from public, anon, authenticated;
revoke execute on function public._priority_employer_for(text) from public, anon, authenticated;
revoke execute on function public._jobs_set_priority_employer() from public, anon, authenticated;
revoke execute on function public._retag_priority_jobs() from public, anon, authenticated;
revoke execute on function public._priority_match_keys(text, text[]) from public, anon, authenticated;
revoke execute on function public.admin_upsert_priority_employer(jsonb) from public, anon, authenticated;
revoke execute on function public.admin_set_priority_employer_enabled(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.admin_priority_coverage() from public, anon, authenticated;
revoke execute on function public.ingest_record_priority_results(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.ingest_api_usage(text) from public, anon, authenticated;
revoke execute on function public.admin_update_setting(text, jsonb) from public, anon, authenticated;

grant execute on function public.admin_upsert_priority_employer(jsonb) to authenticated;
grant execute on function public.admin_set_priority_employer_enabled(uuid, boolean) to authenticated;
grant execute on function public.admin_priority_coverage() to authenticated;
grant execute on function public.admin_update_setting(text, jsonb) to authenticated;
grant execute on function public.ingest_record_priority_results(uuid, jsonb) to service_role;
grant execute on function public.ingest_api_usage(text) to service_role;
grant execute on function public.normalise_employer_name(text) to service_role;

-- ---------------------------------------------------------------------------
-- Client-prioritised employers (requirements workbook; feasibility doc section 6.5)
-- ---------------------------------------------------------------------------
-- Adzuna names were checked against Adzuna's top_companies endpoint and `company` search on 16 Dec 2026.
-- Where Adzuna has no such company (HTTP 400 or 0 adverts), no Adzuna search is configured and the
-- employer is monitored by careers alerts and manual submission. Integration status is NOT set to
-- operational here: only a discovery run that actually searches the employer can do that.

insert into public.priority_employers
  (name, aliases, careers_url, methods, adzuna_company, reed_keywords, direct_status, alert_status, notes)
values
  ('Meta', array['Meta Platforms', 'Meta Platforms Inc', 'Facebook'], 'https://www.metacareers.com',
   array['careers_alert', 'manual'], null, null, 'permission_required', 'required',
   'Adzuna has no company called Meta or Meta Platforms (HTTP 400, 16 Dec 2026). metacareers.com has no public jobs API; its terms prohibit automated collection. Set up Meta careers alerts and add roles by hand.'),
  ('Deloitte', array['Deloitte UK', 'Deloitte LLP', 'Deloitte Digital'], 'https://www.deloitte.com/uk',
   array['adzuna', 'reed', 'careers_alert', 'manual'], 'Deloitte', 'Deloitte', 'permission_required', 'required',
   'Adzuna lists Deloitte (122 adverts, 16 Dec 2026). UK careers site apply.deloitte.co.uk (Avature) disallows automated crawling; an official feed needs Deloitte''s permission.'),
  ('NatWest Group', array['NatWest', 'NatWest Markets', 'Royal Bank of Scotland', 'RBS', 'Coutts'], 'https://jobs.natwestgroup.com',
   array['adzuna', 'reed', 'careers_alert', 'manual'], 'NatWest', 'NatWest', 'permission_required', 'required',
   'Adzuna lists NatWest (104 adverts, 16 Dec 2026). No public jobs API or feed on jobs.natwestgroup.com.'),
  ('PwC UK', array['PwC', 'PricewaterhouseCoopers', 'PricewaterhouseCoopers LLP'], 'https://www.pwc.co.uk/careers',
   array['reed', 'careers_alert', 'manual'], null, 'PwC', 'permission_required', 'required',
   'Adzuna returned 0 adverts for PwC and PricewaterhouseCoopers (16 Dec 2026). jobs.pwc.co.uk (Phenom/Workday) has no public API; PwC says recruitment goes through its own site.'),
  ('SAP', array['SAP UK', 'SAP SE', 'SAP (UK) Limited'], 'https://jobs.sap.com',
   array['adzuna', 'reed', 'careers_alert', 'manual'], 'SAP', 'SAP', 'permission_required', 'required',
   'Adzuna lists SAP (65 adverts, 16 Dec 2026). jobs.sap.com (SuccessFactors): robots.txt disallows search URLs; no public jobs API.'),
  ('Siemens', array['Siemens plc', 'Siemens Digital Industries', 'Siemens Digital Industries Software', 'Siemens Mobility'], 'https://jobs.siemens.com',
   array['adzuna', 'reed', 'careers_alert', 'manual'], 'Siemens', 'Siemens', 'permission_required', 'required',
   'Adzuna lists Siemens (342 adverts, 16 Dec 2026). Careers site on Avature, no public API; job sitemaps exist but reuse needs Siemens'' permission. Siemens Energy and Siemens Healthineers are separate companies and not included.'),
  ('Akamai', array['Akamai Technologies'], 'https://www.akamai.com/careers',
   array['careers_alert', 'manual'], null, null, 'not_available', 'required',
   'Adzuna has no company called Akamai Technologies (HTTP 400, 16 Dec 2026); "Akamai Financial Markets" is a different company. No public jobs API found.'),
  ('Virgin Media O2', array['VMO2', 'Virgin Media', 'Virgin Media O2 Business'], 'https://careers.virginmediao2.co.uk',
   array['adzuna', 'reed', 'careers_alert', 'manual'], 'Virgin Media O2', 'Virgin Media O2', 'permission_required', 'required',
   'Adzuna lists Virgin Media O2 (5 adverts, 16 Dec 2026). Careers site on Avature, no public API; request an official feed from VMO2 resourcing.'),
  ('Vodafone', array['Vodafone UK', 'Vodafone Group'], 'https://careers.vodafone.com',
   array['adzuna', 'reed', 'careers_alert', 'manual'], 'Vodafone', 'Vodafone', 'permission_required', 'required',
   'Adzuna lists Vodafone (3 adverts, 16 Dec 2026). opportunities.vodafone.com (SuccessFactors) disallows /services/ feeds in robots.txt.'),
  ('BT Group', array['BT', 'British Telecommunications', 'British Telecom'], 'https://jobs.bt.com',
   array['adzuna', 'reed', 'careers_alert', 'manual'], 'BT Group', 'BT', 'permission_required', 'required',
   'Adzuna lists "BT Group" (1 advert, 16 Dec 2026); Adzuna lists BT''s EE brand separately (EE is not included: add it as another name if wanted). jobs.bt.com (SuccessFactors) disallows /services/ feeds.'),
  ('Snap Inc.', array['Snap', 'Snapchat'], 'https://careers.snap.com',
   array['careers_alert', 'manual'], null, null, 'not_available', 'required',
   'Adzuna has no company called Snap Inc (HTTP 400, 16 Dec 2026); "Snap Surveys" is a different company. careers.snap.com has no public API or feed.'),
  ('Amazon', array['Amazon UK', 'Amazon UK Services', 'Amazon Web Services', 'AWS', 'Amazon Development Centre'], 'https://www.amazon.jobs',
   array['adzuna', 'reed', 'careers_alert', 'manual'], 'Amazon', 'Amazon', 'permission_required', 'required',
   'Adzuna lists Amazon (1,553 adverts, mostly operations; 16 Dec 2026). "Amazon Flex" (delivery) is listed separately and not included. amazon.jobs disallows automated access.'),
  ('Visa', array['Visa Inc', 'Visa Europe'], 'https://corporate.visa.com/en/careers.html',
   array['direct', 'careers_alert', 'manual'], null, null, 'available', 'required',
   'Direct: Visa''s SmartRecruiters board (employer board smartrecruiters-visa, official public API). Adzuna returned 0 adverts for Visa (16 Dec 2026).')
on conflict (name) do nothing;

update public.priority_employers e set
  match_keys = public._priority_match_keys(e.name, e.aliases),
  integration_status = case when e.methods && array['adzuna', 'reed'] then 'untested' else 'not_configured' end,
  direct_source_id = (select s.id from public.sources s where s.key = 'smartrecruiters-visa' and e.name = 'Visa')
where e.last_checked_at is null;

-- Tag roles already in the database.
select public._retag_priority_jobs();
