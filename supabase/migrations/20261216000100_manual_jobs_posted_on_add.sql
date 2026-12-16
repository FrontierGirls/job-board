-- Manually added roles are dated by when an administrator added them (client decision, 16 Dec 2026).
--
-- Discovered roles keep the date the source states (never an "updated" date; unknown stays NULL and
-- is flagged for review). For roles an administrator adds by hand, the posting date is the moment
-- they were added, so they sort and age like any other role and are not flagged "posting date unknown".

create or replace function public._manual_job_posted_on_add()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_manual then
    new.posted_at := coalesce(new.created_at, now());
    new.review_flags := array_remove(coalesce(new.review_flags, '{}'), 'unknown_posting_date');
  end if;
  return new;
end;
$$;

revoke execute on function public._manual_job_posted_on_add() from public, anon, authenticated;

drop trigger if exists jobs_manual_posted_on_add on public.jobs;
create trigger jobs_manual_posted_on_add before insert on public.jobs
  for each row execute function public._manual_job_posted_on_add();

-- Existing manual roles: use the day they were added.
update public.jobs
set posted_at = created_at,
    review_flags = array_remove(review_flags, 'unknown_posting_date')
where is_manual and posted_at is null;
