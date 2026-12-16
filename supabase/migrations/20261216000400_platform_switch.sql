-- Switch every board of one platform (connector) on or off in one step.
--
-- Switching on records the calling administrator's terms confirmation on each board it turns on, exactly
-- as admin_set_source_enabled does one board at a time, so p_terms_confirmed must be true. Boards whose
-- terms are 'restricted', or whose config is incomplete, are skipped and reported, never switched on.
-- Catalogue and manual entries can never be switched on. Switching off needs no confirmation.
-- Returns {"connector", "enabled", "changed", "already", "skipped": [{"key", "name", "reason"}]}.
create or replace function public.admin_set_platform_enabled(
  p_connector text, p_enabled boolean, p_terms_confirmed boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_src     public.sources;
  v_problem text;
  v_changed int := 0;
  v_already int := 0;
  v_skipped jsonb := '[]'::jsonb;
begin
  perform public.require_admin();

  if p_connector is null or p_connector in ('manual', 'catalogue') then
    raise exception 'Choose a supported platform; catalogue and manual entries cannot be switched on together'
      using errcode = '22023';
  end if;
  if not exists (select 1 from public.sources where connector = p_connector) then
    raise exception 'No sources use the % platform', p_connector using errcode = 'P0002';
  end if;
  if p_enabled and not coalesce(p_terms_confirmed, false) then
    raise exception 'Confirm you have checked the terms, access, attribution and rate limits for this platform before switching its boards on'
      using errcode = '22023';
  end if;

  for v_src in select * from public.sources where connector = p_connector order by name for update loop
    if not p_enabled then
      if v_src.enabled then
        update public.sources set enabled = false where id = v_src.id;
        v_changed := v_changed + 1;
      else
        v_already := v_already + 1;
      end if;
      continue;
    end if;

    if v_src.enabled then
      v_already := v_already + 1;
      continue;
    end if;
    if v_src.terms_status = 'restricted' then
      v_skipped := v_skipped || jsonb_build_object('key', v_src.key, 'name', v_src.name,
                                                   'reason', 'Terms marked restricted');
      continue;
    end if;
    v_problem := public._source_config_problem(v_src.connector, v_src.config);
    if v_problem is not null then
      v_skipped := v_skipped || jsonb_build_object('key', v_src.key, 'name', v_src.name, 'reason', v_problem);
      continue;
    end if;

    update public.sources
    set enabled = true,
        terms_status = 'permitted',
        terms_checked_at = now(),
        terms_checked_by = auth.uid()
    where id = v_src.id;
    v_changed := v_changed + 1;
  end loop;

  return jsonb_build_object('connector', p_connector, 'enabled', p_enabled, 'changed', v_changed,
                            'already', v_already, 'skipped', v_skipped);
end;
$$;

revoke execute on function public.admin_set_platform_enabled(text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.admin_set_platform_enabled(text, boolean, boolean) to authenticated;
