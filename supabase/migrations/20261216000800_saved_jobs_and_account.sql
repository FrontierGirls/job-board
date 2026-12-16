-- Fellows can save roles to come back to, and update their own display name from an Account page
-- (client request, 16 Dec 2026). Same pattern as application tracking (20261215000200): store only
-- (user, job, time); each Fellow sees only their own rows; no admin read access; browser roles get
-- SELECT only and every write goes through a SECURITY DEFINER function (invariant 2).

create table public.job_saves (
  user_id  uuid not null references public.profiles (id) on delete cascade,
  job_id   uuid not null references public.jobs (id) on delete cascade,
  saved_at timestamptz not null default now(),
  primary key (user_id, job_id)
);
create index job_saves_job_idx on public.job_saves (job_id);

alter table public.job_saves enable row level security;
revoke all on public.job_saves from anon, authenticated;
grant select on public.job_saves to authenticated;
grant all on public.job_saves to service_role;

create policy "job_saves: own rows" on public.job_saves
  for select to authenticated
  using (user_id = auth.uid() and public.is_active_member());

-- Save a role. Only roles currently on the Fellow board can be saved.
create or replace function public.fellow_save_job(p_job_id uuid)
returns public.job_saves
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row public.job_saves;
begin
  if not public.is_active_member() then
    raise exception 'Sign in to save roles' using errcode = '42501';
  end if;
  if not exists (select 1 from public.fellow_jobs f where f.id = p_job_id) then
    raise exception 'This role is no longer on the board' using errcode = 'P0002';
  end if;
  insert into public.job_saves (user_id, job_id)
  values (auth.uid(), p_job_id)
  on conflict (user_id, job_id) do nothing;
  select * into v_row from public.job_saves s where s.user_id = auth.uid() and s.job_id = p_job_id;
  return v_row;
end;
$$;

create or replace function public.fellow_unsave_job(p_job_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not public.is_active_member() then
    raise exception 'Sign in to save roles' using errcode = '42501';
  end if;
  delete from public.job_saves s where s.user_id = auth.uid() and s.job_id = p_job_id;
end;
$$;

-- The signed-in Fellow's saved roles with public job details. Saved roles stay listed after they
-- close; `is_open` says whether the role is still on the board.
create or replace function public.fellow_my_saved_jobs()
returns table (
  job_id      uuid,
  saved_at    timestamptz,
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
    raise exception 'Sign in to save roles' using errcode = '42501';
  end if;
  return query
    select s.job_id, s.saved_at, j.title, j.company, j.location, j.region, j.apply_url, j.deadline,
           exists (select 1 from public.fellow_jobs f where f.id = s.job_id)
    from public.job_saves s
    join public.jobs j on j.id = s.job_id
    where s.user_id = auth.uid()
    order by s.saved_at desc;
end;
$$;

-- A signed-in member changes their own display name. Nothing else on the profile (email, role,
-- status) can be changed here.
create or replace function public.update_my_profile(p_full_name text)
returns public.profiles
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g')), '');
  v_row  public.profiles;
begin
  if not public.is_active_member() then
    raise exception 'Sign in to update your account' using errcode = '42501';
  end if;
  if v_name is not null and length(v_name) > 100 then
    raise exception 'Use up to 100 characters for your name' using errcode = '22023';
  end if;
  update public.profiles set full_name = v_name where id = auth.uid() returning * into v_row;
  return v_row;
end;
$$;

revoke execute on function public.fellow_save_job(uuid) from public, anon, authenticated;
revoke execute on function public.fellow_unsave_job(uuid) from public, anon, authenticated;
revoke execute on function public.fellow_my_saved_jobs() from public, anon, authenticated;
revoke execute on function public.update_my_profile(text) from public, anon, authenticated;
grant execute on function public.fellow_save_job(uuid) to authenticated, service_role;
grant execute on function public.fellow_unsave_job(uuid) to authenticated, service_role;
grant execute on function public.fellow_my_saved_jobs() to authenticated, service_role;
grant execute on function public.update_my_profile(text) to authenticated, service_role;
