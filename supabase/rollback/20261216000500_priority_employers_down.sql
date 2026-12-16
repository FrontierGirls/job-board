-- ROLLBACK for supabase/migrations/20261216000500_priority_employers.sql (NOT a migration; run by hand only).
--
-- Order: 1) revert the application commit on main and let Vercel + discovery pick it up (the old code never reads
-- these objects); 2) then run this file once against the database:
--    npx supabase db query --linked -f supabase/rollback/20261216000500_priority_employers_down.sql --yes
-- Removes only what the migration added: the priority table, the jobs column, the new functions and the four Adzuna
-- settings, and restores admin_update_setting exactly as 20261215000500 defined it. No other data is touched.
-- Discovery-run counts keep their extra "api_calls"/"priority" keys (harmless to the old code).

begin;

drop trigger if exists jobs_priority_employer on public.jobs;
drop function if exists public._jobs_set_priority_employer();
drop index if exists public.jobs_priority_employer_idx;
alter table public.jobs drop column if exists priority_employer_id;

drop function if exists public.admin_upsert_priority_employer(jsonb);
drop function if exists public.admin_set_priority_employer_enabled(uuid, boolean);
drop function if exists public.admin_priority_coverage();
drop function if exists public.ingest_record_priority_results(uuid, jsonb);
drop function if exists public.ingest_api_usage(text);
drop function if exists public._retag_priority_jobs();
drop function if exists public._priority_match_keys(text, text[]);
drop function if exists public._priority_employer_for(text);
drop table if exists public.priority_employers;
drop function if exists public.normalise_employer_name(text);

delete from public.app_settings
where key in ('adzuna_calls_per_run', 'adzuna_calls_per_day', 'adzuna_calls_per_week', 'adzuna_calls_per_month');

-- admin_update_setting as defined in 20261215000500_people_and_eligibility_settings.sql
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
    -- Keep the canonical order so the value is stable.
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

revoke execute on function public.admin_update_setting(text, jsonb) from public, anon, authenticated;
grant execute on function public.admin_update_setting(text, jsonb) to authenticated;

delete from supabase_migrations.schema_migrations where version = '20261216000500';

commit;
