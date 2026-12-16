-- Application tracking for Fellows (FR23, brought forward from post-MVP at the product
-- owner's request on 15 Dec 2026).
--
-- A Fellow can mark a role they applied to (on the employer's site) and see their own list.
-- Stores only (user, job, time): no CV, no application content. Each Fellow sees only their
-- own rows; there is no admin read access. Writes go through SECURITY DEFINER functions:
-- browser roles get SELECT only (invariant 2).

create table public.job_applications (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  job_id     uuid not null references public.jobs (id) on delete cascade,
  applied_at timestamptz not null default now(),
  primary key (user_id, job_id)
);

create index job_applications_job_idx on public.job_applications (job_id);

alter table public.job_applications enable row level security;

revoke all on public.job_applications from anon, authenticated;
grant select on public.job_applications to authenticated;
grant all on public.job_applications to service_role;

create policy "job_applications: own rows" on public.job_applications
  for select to authenticated
  using (user_id = auth.uid() and public.is_active_member());

-- Record that the signed-in Fellow applied. Only for roles currently on the Fellow board.
create or replace function public.fellow_mark_applied(p_job_id uuid)
returns public.job_applications
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row public.job_applications;
begin
  if not public.is_active_member() then
    raise exception 'Sign in to track applications' using errcode = '42501';
  end if;
  if not exists (select 1 from public.fellow_jobs f where f.id = p_job_id) then
    raise exception 'This role is no longer on the board' using errcode = 'P0002';
  end if;

  insert into public.job_applications (user_id, job_id)
  values (auth.uid(), p_job_id)
  on conflict (user_id, job_id) do nothing;

  select * into v_row from public.job_applications a
  where a.user_id = auth.uid() and a.job_id = p_job_id;
  return v_row;
end;
$$;

-- Undo a mark (e.g. pressed "Yes" by mistake).
create or replace function public.fellow_unmark_applied(p_job_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.is_active_member() then
    raise exception 'Sign in to track applications' using errcode = '42501';
  end if;
  delete from public.job_applications a where a.user_id = auth.uid() and a.job_id = p_job_id;
end;
$$;

-- The signed-in Fellow's applications with public job details. Roles stay in the list after
-- they close; `is_open` says whether the role is still on the board.
create or replace function public.fellow_my_applications()
returns table (
  job_id      uuid,
  applied_at  timestamptz,
  title       text,
  company     text,
  location    text,
  region      text,
  apply_url   text,
  deadline    date,
  is_open     boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_active_member() then
    raise exception 'Sign in to track applications' using errcode = '42501';
  end if;
  return query
    select a.job_id, a.applied_at, j.title, j.company, j.location, j.region, j.apply_url, j.deadline,
           exists (select 1 from public.fellow_jobs f where f.id = a.job_id)
    from public.job_applications a
    join public.jobs j on j.id = a.job_id
    where a.user_id = auth.uid()
    order by a.applied_at desc;
end;
$$;

revoke execute on function public.fellow_mark_applied(uuid) from public, anon, authenticated;
revoke execute on function public.fellow_unmark_applied(uuid) from public, anon, authenticated;
revoke execute on function public.fellow_my_applications() from public, anon, authenticated;
grant execute on function public.fellow_mark_applied(uuid) to authenticated, service_role;
grant execute on function public.fellow_unmark_applied(uuid) to authenticated, service_role;
grant execute on function public.fellow_my_applications() to authenticated, service_role;
