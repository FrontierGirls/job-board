-- Frontier Job Board: access control
--
-- Model
--   * Browser clients (anon / authenticated) never write tables directly.
--     Every change goes through a SECURITY DEFINER function that checks the
--     caller's role (see 20261214000300_admin_api.sql).
--   * Admins can read every table through RLS.
--   * Fellows read only public.fellow_jobs: published, unexpired jobs and only
--     the public columns. They cannot see pending/rejected jobs, scores,
--     verification notes, flags, raw payloads or other users.
--   * The ingestion engine uses the service_role key (server-side only) and the
--     ingest_* functions in 20261214000400_ingestion_api.sql.

-- ---------------------------------------------------------------------------
-- Role helpers
-- ---------------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'
  );
$$;

create or replace function public.is_active_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'active'
  );
$$;

create or replace function public.require_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles              enable row level security;
alter table public.app_settings          enable row level security;
alter table public.role_families         enable row level security;
alter table public.sources               enable row level security;
alter table public.discovery_runs        enable row level security;
alter table public.discovery_run_sources enable row level security;
alter table public.jobs                  enable row level security;
alter table public.job_events            enable row level security;

-- Defence in depth: remove Supabase's default table privileges for client
-- roles, then grant read-only access that RLS narrows further.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on
  public.profiles, public.app_settings, public.role_families, public.sources,
  public.discovery_runs, public.discovery_run_sources, public.jobs, public.job_events
to authenticated;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

create policy "profiles: own row or admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy "app_settings: admins" on public.app_settings
  for select to authenticated using ((select public.is_admin()));

create policy "role_families: admins" on public.role_families
  for select to authenticated using ((select public.is_admin()));

create policy "sources: admins" on public.sources
  for select to authenticated using ((select public.is_admin()));

create policy "discovery_runs: admins" on public.discovery_runs
  for select to authenticated using ((select public.is_admin()));

create policy "discovery_run_sources: admins" on public.discovery_run_sources
  for select to authenticated using ((select public.is_admin()));

create policy "jobs: admins" on public.jobs
  for select to authenticated using ((select public.is_admin()));

create policy "job_events: admins" on public.job_events
  for select to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Fellow-facing view
-- ---------------------------------------------------------------------------
-- Runs with the view owner's rights (deliberately NOT security_invoker) so it
-- can read published rows from public.jobs without giving Fellows any access to
-- the table. The is_active_member() check means anonymous or disabled users get
-- no rows. Only public columns are listed here; add columns with care.

create view public.fellow_jobs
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
  j.published_at
from public.jobs j
join public.sources s on s.id = j.source_id
where j.status = 'published'
  and (j.deadline is null or j.deadline >= current_date)
  and public.is_active_member();

comment on view public.fellow_jobs is
  'Published, unexpired jobs with public columns only. The only job data Fellows can read.';

revoke all on public.fellow_jobs from anon, authenticated;
grant select on public.fellow_jobs to authenticated;

-- Filter options for the Fellow board (only values that appear on live jobs).
create or replace function public.get_job_filter_options()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.is_active_member() then
    jsonb_build_object(
      'role_families',     coalesce((select jsonb_agg(distinct f.role_family order by f.role_family)
                                       from public.fellow_jobs f where f.role_family is not null), '[]'::jsonb),
      'regions',           coalesce((select jsonb_agg(distinct f.region order by f.region)
                                       from public.fellow_jobs f), '[]'::jsonb),
      'opportunity_types', coalesce((select jsonb_agg(distinct f.opportunity_type order by f.opportunity_type)
                                       from public.fellow_jobs f), '[]'::jsonb),
      'workplace_types',   coalesce((select jsonb_agg(distinct f.workplace_type order by f.workplace_type)
                                       from public.fellow_jobs f), '[]'::jsonb)
    )
  else null end;
$$;
