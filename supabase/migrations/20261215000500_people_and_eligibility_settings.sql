-- People list with invitation status, and admin-configurable geography and opportunity types.
--
-- 1. admin_list_people(): profiles plus the invitation/sign-in timestamps Supabase Auth keeps in
--    auth.users (which browsers cannot read). Admins only. Exposes no other auth data.
-- 2. Two settings, read by the ingestion filters (ingestion/frontier_ingest/filters.py):
--      target_regions     regions a role must be in (defaults = the agreed criteria:
--                         London, North West England, remote with UK eligibility)
--      opportunity_types  opportunity types discovery keeps (default = every supported type)
--    "Outside the UK" can never be selected. Roles with unclear location still go to review.
-- 3. admin_update_setting() validates the two new keys; existing keys behave exactly as before.

insert into public.app_settings (key, value, description) values
  ('target_regions', '["london", "north_west", "uk_remote"]',
   'Regions discovery keeps: london, north_west, uk_remote (remote with UK eligibility), uk_other (rest of the UK). Roles outside the UK are never kept; unclear locations go to review.'),
  ('opportunity_types', '["job", "internship", "placement", "fellowship", "contract", "freelance", "apprenticeship", "graduate"]',
   'Opportunity types discovery keeps. Roles of other types are skipped.')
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

create or replace function public.admin_list_people()
returns table (
  id              uuid,
  email           text,
  full_name       text,
  role            text,
  status          text,
  created_at      timestamptz,
  invited_at      timestamptz,
  last_sign_in_at timestamptz,
  invitation      text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
    select p.id, p.email, p.full_name, p.role, p.status, p.created_at,
           u.invited_at, u.last_sign_in_at,
           case
             when u.last_sign_in_at is not null then 'joined'
             when u.invited_at is not null then 'invited'
             else 'not_signed_in'
           end
    from public.profiles p
    left join auth.users u on u.id = p.id
    order by p.role, p.email
    limit 2000;
end;
$$;

comment on function public.admin_list_people() is
  'Admins only: people with access, plus invitation status (invited / joined / not_signed_in) from auth.users.';

revoke execute on function public.admin_update_setting(text, jsonb) from public, anon, authenticated;
grant execute on function public.admin_update_setting(text, jsonb) to authenticated;
revoke execute on function public.admin_list_people() from public, anon, authenticated;
grant execute on function public.admin_list_people() to authenticated;
