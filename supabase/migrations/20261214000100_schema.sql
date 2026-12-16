-- Frontier Job Board: core schema
-- Tables only. Security (RLS, grants, views) is in 20261214000200_security.sql.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Normalised company|title key used to flag possible cross-source duplicates.
-- Must stay IMMUTABLE because it backs a generated column.
create or replace function public.job_fingerprint(p_company text, p_title text)
returns text
language sql
immutable
set search_path = ''
as $$
  select
    regexp_replace(
      regexp_replace(lower(coalesce(p_company, '')), '\m(ltd|limited|plc|inc|llc|llp|group|uk)\M', '', 'g'),
      '[^a-z0-9]+', '', 'g'
    )
    || '|'
    || regexp_replace(lower(coalesce(p_title, '')), '[^a-z0-9]+', '', 'g');
$$;

-- ---------------------------------------------------------------------------
-- People and access
-- ---------------------------------------------------------------------------

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text,
  role        text not null default 'fellow' check (role in ('admin', 'fellow')),
  status      text not null default 'active' check (status in ('active', 'disabled')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.profiles is
  'One row per Supabase Auth user. Minimal data only: email, optional name, role, status.';

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Every new auth user gets a Fellow profile. Roles are never taken from
-- user-editable metadata; admins promote users through admin_set_user_role().
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Configuration
-- ---------------------------------------------------------------------------

create table public.app_settings (
  key          text primary key,
  value        jsonb not null,
  description  text,
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.profiles (id) on delete set null
);

create trigger app_settings_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();

create table public.role_families (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  job_titles    text[] not null default '{}',  -- agreed titles from the requirements
  match_terms   text[] not null default '{}',  -- phrases that place a job title in this family
  search_terms  text[] not null default '{}',  -- queries sent to keyword-search APIs (Adzuna, Reed)
  enabled       boolean not null default true,
  sort_order    int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create trigger role_families_updated_at before update on public.role_families
  for each row execute function public.set_updated_at();

create table public.sources (
  id                uuid primary key default gen_random_uuid(),
  key               text not null unique check (key ~ '^[a-z0-9][a-z0-9_-]{1,62}$'),
  name              text not null,
  website           text,
  connector         text not null check (connector in (
                      'adzuna', 'reed', 'arbeitnow', 'himalayas', 'remotive', 'remoteok',
                      'weworkremotely', 'greenhouse', 'lever', 'ashby', 'smartrecruiters',
                      'manual', 'catalogue')),
  config            jsonb not null default '{}'::jsonb,
  enabled           boolean not null default false,
  terms_status      text not null default 'unverified'
                      check (terms_status in ('unverified', 'permitted', 'restricted')),
  terms_checked_at  timestamptz,
  terms_checked_by  uuid references public.profiles (id) on delete set null,
  attribution       text,
  requires_secrets  text[] not null default '{}',
  catalogue_method  text,
  notes             text,
  last_run_at       timestamptz,
  last_run_status   text,
  last_error        text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint sources_enabled_requires_permitted check (
    not enabled or (terms_status = 'permitted' and connector not in ('manual', 'catalogue'))
  )
);
comment on column public.sources.connector is
  '"catalogue" = candidate from the trusted-source list with no integration; cannot be enabled. "manual" = jobs added by admins.';

create trigger sources_updated_at before update on public.sources
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Discovery runs
-- ---------------------------------------------------------------------------

create table public.discovery_runs (
  id                uuid primary key default gen_random_uuid(),
  trigger           text not null check (trigger in ('admin', 'schedule', 'manual')),
  status            text not null default 'queued'
                      check (status in ('queued', 'running', 'completed', 'partial_failure', 'failed')),
  requested_by      uuid references public.profiles (id) on delete set null,
  requested_at      timestamptz not null default now(),
  started_at        timestamptz,
  finished_at       timestamptz,
  duration_seconds  int,
  stats             jsonb not null default '{}'::jsonb,
  error             text,
  github_run_url    text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index discovery_runs_status_idx on public.discovery_runs (status, requested_at desc);

create trigger discovery_runs_updated_at before update on public.discovery_runs
  for each row execute function public.set_updated_at();

create table public.discovery_run_sources (
  id           bigint generated always as identity primary key,
  run_id       uuid not null references public.discovery_runs (id) on delete cascade,
  source_id    uuid not null references public.sources (id) on delete cascade,
  status       text not null check (status in ('success', 'failed', 'skipped')),
  counts       jsonb not null default '{}'::jsonb,
  error        text,
  duration_ms  int,
  created_at   timestamptz not null default now(),
  unique (run_id, source_id)
);

-- ---------------------------------------------------------------------------
-- Jobs
-- ---------------------------------------------------------------------------

create table public.jobs (
  id                      uuid primary key default gen_random_uuid(),
  source_id               uuid not null references public.sources (id),
  source_job_id           text not null,
  fingerprint             text generated always as (public.job_fingerprint(company, title)) stored,

  -- Public listing fields (exposed to Fellows through public.fellow_jobs once published)
  title                   text not null check (btrim(title) <> ''),
  company                 text,
  location                text,
  region                  text not null default 'unknown'
                            check (region in ('london', 'north_west', 'uk_remote', 'uk_other', 'outside_uk', 'unknown')),
  workplace_type          text not null default 'unknown'
                            check (workplace_type in ('onsite', 'hybrid', 'remote', 'unknown')),
  opportunity_type        text not null default 'job'
                            check (opportunity_type in ('job', 'internship', 'placement', 'fellowship',
                                                        'contract', 'freelance', 'apprenticeship', 'graduate')),
  seniority               text not null default 'unknown'
                            check (seniority in ('entry', 'junior', 'mid', 'senior', 'unknown')),
  role_family             text,
  description             text,
  salary                  text,             -- only when the source states it; never predicted or invented
  apply_url               text not null check (apply_url ~* '^https?://'),
  source_url              text,
  posted_at               timestamptz,      -- publication date from the source; NULL when unknown
  source_updated_at       timestamptz,      -- kept separate: never used as a posting date
  deadline                date,             -- closing date from the source or an admin; NULL when unknown
  deadline_source         text,             -- where the deadline came from, e.g. 'reed:expirationDate', 'admin'
  uk_eligibility          text not null default 'unknown' check (uk_eligibility in ('yes', 'no', 'unknown')),
  eligibility_notes       text,             -- employer-stated experience / right-to-work / clearance text
  sponsorship             text not null default 'unknown'
                            check (sponsorship in ('offered', 'not_offered', 'unknown')),
  attribution             text,

  -- Moderation (internal; never exposed to Fellows)
  status                  text not null default 'pending'
                            check (status in ('pending', 'published', 'rejected', 'archived', 'expired')),
  review_flags            text[] not null default '{}',
  fit_score               int check (fit_score between 0 and 100),
  possible_duplicate_of   uuid references public.jobs (id) on delete set null,
  verification_status     text not null default 'unverified'
                            check (verification_status in ('unverified', 'verified', 'uncertain')),
  verification            jsonb not null default '{}'::jsonb,
  link_status             text not null default 'unchecked'
                            check (link_status in ('unchecked', 'ok', 'broken', 'error')),
  link_http_status        int,
  link_checked_at         timestamptz,
  employer_verified_hint  text,             -- e.g. 'employer_ats' when listed on the employer's own ATS board
  internal_notes          text,
  locked_fields           text[] not null default '{}',  -- admin-edited fields that ingestion must not overwrite
  is_manual               boolean not null default false,
  raw                     jsonb,

  -- Lifecycle
  first_seen_at           timestamptz not null default now(),
  last_seen_at            timestamptz,
  last_seen_run_id        uuid references public.discovery_runs (id) on delete set null,
  missed_runs             int not null default 0,
  closed_reason           text,
  closed_at               timestamptz,
  published_at            timestamptz,
  reviewed_at             timestamptz,
  reviewed_by             uuid references public.profiles (id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),

  unique (source_id, source_job_id)
);

create index jobs_status_idx on public.jobs (status);
create index jobs_fingerprint_idx on public.jobs (fingerprint);
create index jobs_published_idx on public.jobs (published_at desc) where status = 'published';
create index jobs_pending_idx on public.jobs (fit_score desc nulls last, first_seen_at desc) where status = 'pending';

create trigger jobs_updated_at before update on public.jobs
  for each row execute function public.set_updated_at();

-- Review history and system events (FR06 "retain review history").
create table public.job_events (
  id          bigint generated always as identity primary key,
  job_id      uuid not null references public.jobs (id) on delete cascade,
  action      text not null check (action in ('discovered', 'created', 'approved', 'rejected', 'archived',
                                              'restored', 'edited', 'expired', 'reopened')),
  from_status text,
  to_status   text,
  actor_id    uuid references public.profiles (id) on delete set null,  -- NULL = automated system
  note        text,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index job_events_job_idx on public.job_events (job_id, created_at desc);
