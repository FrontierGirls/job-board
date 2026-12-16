-- Admins can delete rejected, expired and removed (archived) roles from the admin portal to free up the
-- lists (client request, 16 Dec 2026). The row stays in the database: discovery keeps recognising it (so it is
-- never re-added as new), its review history is kept, and Fellows are unaffected (they only ever see published
-- roles). A deleted role that discovery later re-lists as live (an expired role reopening) comes back to Review.

alter table public.jobs
  add column hidden_at timestamptz,
  add column hidden_by uuid references public.profiles (id) on delete set null;

comment on column public.jobs.hidden_at is
  'Set when an admin deleted this closed role from the portal. The row is kept; admin lists exclude it.';

alter table public.job_events drop constraint job_events_action_check;
alter table public.job_events add constraint job_events_action_check
  check (action in ('discovered', 'created', 'approved', 'rejected', 'archived',
                    'restored', 'edited', 'expired', 'reopened', 'deleted'));

-- A role that becomes live again (pending or published) is no longer deleted.
create or replace function public._jobs_unhide_when_live()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.hidden_at is not null and new.status in ('pending', 'published') then
    new.hidden_at := null;
    new.hidden_by := null;
  end if;
  return new;
end;
$$;

create trigger jobs_unhide_when_live before update of status on public.jobs
  for each row execute function public._jobs_unhide_when_live();

create or replace function public.admin_delete_jobs(p_job_ids uuid[], p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job     record;
  v_deleted int := 0;
  v_skipped int;
begin
  perform public.require_admin();

  if p_job_ids is null or cardinality(p_job_ids) = 0 then
    raise exception 'Choose at least one role' using errcode = '22023';
  end if;
  if cardinality(p_job_ids) > 1000 then
    raise exception 'Up to 1,000 roles at a time' using errcode = '22023';
  end if;

  for v_job in
    select id, status from public.jobs
    where id = any (p_job_ids) and hidden_at is null and status in ('rejected', 'expired', 'archived')
    for update
  loop
    update public.jobs set hidden_at = now(), hidden_by = auth.uid() where id = v_job.id;
    perform public._log_job_event(v_job.id, 'deleted', v_job.status, v_job.status, auth.uid(),
                                  nullif(btrim(coalesce(p_note, '')), ''), '{}'::jsonb);
    v_deleted := v_deleted + 1;
  end loop;

  v_skipped := cardinality(p_job_ids) - v_deleted;
  return jsonb_build_object('deleted', v_deleted, 'skipped', v_skipped);
end;
$$;

revoke execute on function public._jobs_unhide_when_live() from public, anon, authenticated;
revoke execute on function public.admin_delete_jobs(uuid[], text) from public, anon, authenticated;
grant execute on function public.admin_delete_jobs(uuid[], text) to authenticated;
