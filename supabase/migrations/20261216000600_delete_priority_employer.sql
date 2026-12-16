-- Admins can remove an employer from the priority list when it is no longer a priority (client request, 16 Dec 2026).
-- Its roles stay exactly as they are; they only lose the Priority Employer tag (jobs.priority_employer_id is
-- "on delete set null"). Switching an employer off (admin_set_priority_employer_enabled) remains the reversible option.

create or replace function public.admin_delete_priority_employer(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name   text;
  v_tagged int;
begin
  perform public.require_admin();

  select name into v_name from public.priority_employers where id = p_id for update;
  if not found then
    raise exception 'Priority employer not found' using errcode = 'P0002';
  end if;

  select count(*) into v_tagged from public.jobs where priority_employer_id = p_id;
  delete from public.priority_employers where id = p_id;

  return jsonb_build_object('name', v_name, 'untagged_jobs', v_tagged);
end;
$$;

revoke execute on function public.admin_delete_priority_employer(uuid) from public, anon, authenticated;
grant execute on function public.admin_delete_priority_employer(uuid) to authenticated;
