-- Fellow engagement and admin insights (client request, 17 Dec 2026).
--
-- Fellows
--   * Application journey: Applied, Interviewing, Offer, Unsuccessful on their own applications.
--   * Report an opportunity: flag a broken link or an outdated advert. The role gets the 'fellow_report'
--     review flag; admins resolve reports. Reporters are not shown to admins (counts and reasons only).
--   * Job preferences: preferred categories, locations and work arrangements (used to highlight matches).
--   * Feedback on the quality of an opportunity: good fit / not relevant, with an optional reason and comment.
-- Admins
--   * admin_insights: programme reach and outcomes (discovered, approved, saved, applications, interviews,
--     offers, feedback) as totals for a period, by category and per week. Aggregates only: no individual
--     Fellow's saves, applications or feedback are listed.
--   * admin_activity_log: who approved, edited, removed or deleted which role, and when.
--   * admin_system_health: failed or missing scheduled discovery runs and failing sources (banner).
--
-- Every table has RLS; browser roles can only read their own rows, and every write goes through a
-- SECURITY DEFINER function (invariant 2). Opportunity alerts are out of scope for now (client decision).

-- ---------------------------------------------------------------------------
-- Application journey
-- ---------------------------------------------------------------------------

alter table public.job_applications
  add column status text not null default 'applied'
    check (status in ('applied', 'interviewing', 'offer', 'unsuccessful')),
  add column status_updated_at timestamptz,
  add column interviewing_at timestamptz,   -- first time the Fellow recorded an interview (kept if they move on)
  add column offer_at timestamptz;

create or replace function public.fellow_set_application_status(p_job_id uuid, p_status text)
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
  if p_status is null or p_status not in ('applied', 'interviewing', 'offer', 'unsuccessful') then
    raise exception 'Choose Applied, Interviewing, Offer or Unsuccessful' using errcode = '22023';
  end if;
  update public.job_applications a
  set status = p_status,
      status_updated_at = now(),
      interviewing_at = case when p_status = 'interviewing' then coalesce(a.interviewing_at, now()) else a.interviewing_at end,
      offer_at = case when p_status = 'offer' then coalesce(a.offer_at, now()) else a.offer_at end
  where a.user_id = auth.uid() and a.job_id = p_job_id
  returning * into v_row;
  if not found then
    raise exception 'Mark the role as applied first' using errcode = 'P0002';
  end if;
  return v_row;
end;
$$;

-- Same as 20261215000200 plus the journey columns (the return type changes, so it is recreated).
drop function public.fellow_my_applications();
create function public.fellow_my_applications()
returns table (
  job_id            uuid,
  applied_at        timestamptz,
  title             text,
  company           text,
  location          text,
  region            text,
  apply_url         text,
  deadline          date,
  is_open            boolean,
  application_status text,             -- the Fellow's own stage; never the role's moderation status
  status_updated_at  timestamptz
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
           exists (select 1 from public.fellow_jobs f where f.id = a.job_id), a.status, a.status_updated_at
    from public.job_applications a
    join public.jobs j on j.id = a.job_id
    where a.user_id = auth.uid()
    order by a.applied_at desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reports from Fellows
-- ---------------------------------------------------------------------------

create table public.job_reports (
  id              uuid primary key default gen_random_uuid(),
  job_id          uuid not null references public.jobs (id) on delete cascade,
  user_id         uuid references public.profiles (id) on delete set null,
  reason          text not null check (reason in ('broken_link', 'outdated', 'inaccurate', 'other')),
  note            text check (char_length(note) <= 500),
  created_at      timestamptz not null default now(),
  resolved_at     timestamptz,
  resolved_by     uuid references public.profiles (id) on delete set null,
  resolution      text check (resolution in ('fixed', 'removed', 'no_issue')),
  resolution_note text check (char_length(resolution_note) <= 500)
);
create unique index job_reports_one_open_per_fellow on public.job_reports (job_id, user_id) where resolved_at is null;
create index job_reports_open_idx on public.job_reports (job_id) where resolved_at is null;

alter table public.job_reports enable row level security;
revoke all on public.job_reports from anon, authenticated;
grant select on public.job_reports to authenticated;
grant all on public.job_reports to service_role;

create policy "job_reports: own rows" on public.job_reports
  for select to authenticated
  using (user_id = auth.uid() and public.is_active_member());

-- Report a role on the board. One open report per Fellow and role (a second report updates the first).
create or replace function public.fellow_report_job(p_job_id uuid, p_reason text, p_note text default null)
returns public.job_reports
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row  public.job_reports;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.is_active_member() then
    raise exception 'Sign in to report a role' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in ('broken_link', 'outdated', 'inaccurate', 'other') then
    raise exception 'Choose what is wrong with this role' using errcode = '22023';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'Use up to 500 characters' using errcode = '22023';
  end if;
  if not exists (select 1 from public.fellow_jobs f where f.id = p_job_id) then
    raise exception 'This role is no longer on the board' using errcode = 'P0002';
  end if;

  update public.job_reports r set reason = p_reason, note = v_note, created_at = now()
  where r.job_id = p_job_id and r.user_id = auth.uid() and r.resolved_at is null
  returning * into v_row;
  if not found then
    insert into public.job_reports (job_id, user_id, reason, note)
    values (p_job_id, auth.uid(), p_reason, v_note)
    returning * into v_row;
  end if;

  update public.jobs
  set review_flags = array(select distinct f from unnest(review_flags || array['fellow_report']) f)
  where id = p_job_id;
  return v_row;
end;
$$;

-- Open (or recent) reports with role details. Reporters are not identified.
create or replace function public.admin_list_reports(p_include_resolved boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(x order by x ->> 'latest_at' desc)
    from (
      select jsonb_build_object(
        'job_id', j.id, 'title', j.title, 'company', j.company, 'status', j.status, 'apply_url', j.apply_url,
        'link_status', j.link_status,
        'open', count(*) filter (where r.resolved_at is null),
        'reasons', jsonb_agg(distinct r.reason),
        'notes', coalesce(jsonb_agg(r.note order by r.created_at desc) filter (where r.note is not null), '[]'::jsonb),
        'latest_at', max(r.created_at),
        'resolution', (array_agg(r.resolution order by r.resolved_at desc nulls last))[1]) as x
      from public.job_reports r
      join public.jobs j on j.id = r.job_id
      where p_include_resolved or r.resolved_at is null
      group by j.id
    ) t), '[]'::jsonb);
end;
$$;

-- Close every open report on a role. 'removed' records that the role was taken off the board (use Remove
-- from Board for that); 'fixed' that the advert or link was corrected; 'no_issue' that nothing was wrong.
create or replace function public.admin_resolve_reports(p_job_id uuid, p_resolution text, p_note text default null)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  perform public.require_admin();
  if p_resolution is null or p_resolution not in ('fixed', 'removed', 'no_issue') then
    raise exception 'Choose fixed, removed or no issue' using errcode = '22023';
  end if;
  update public.job_reports
  set resolved_at = now(), resolved_by = auth.uid(), resolution = p_resolution,
      resolution_note = nullif(btrim(coalesce(p_note, '')), '')
  where job_id = p_job_id and resolved_at is null;
  get diagnostics v_count = row_count;
  update public.jobs set review_flags = array_remove(review_flags, 'fellow_report') where id = p_job_id;
  if v_count > 0 then
    perform public._log_job_event(p_job_id, 'edited',
      (select status from public.jobs where id = p_job_id), (select status from public.jobs where id = p_job_id),
      auth.uid(), 'Fellow reports resolved: ' || replace(p_resolution, '_', ' '),
      jsonb_build_object('reports_resolved', v_count, 'resolution', p_resolution));
  end if;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Job preferences
-- ---------------------------------------------------------------------------

create table public.fellow_preferences (
  user_id         uuid primary key references public.profiles (id) on delete cascade,
  role_families   text[] not null default '{}',
  regions         text[] not null default '{}',
  workplace_types text[] not null default '{}',
  updated_at      timestamptz not null default now()
);

alter table public.fellow_preferences enable row level security;
revoke all on public.fellow_preferences from anon, authenticated;
grant select on public.fellow_preferences to authenticated;
grant all on public.fellow_preferences to service_role;

create policy "fellow_preferences: own row" on public.fellow_preferences
  for select to authenticated
  using (user_id = auth.uid() and public.is_active_member());

create or replace function public.fellow_set_preferences(
  p_role_families text[], p_regions text[], p_workplace_types text[]
)
returns public.fellow_preferences
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row  public.fellow_preferences;
  v_fams text[] := coalesce(array(select distinct btrim(x) from unnest(coalesce(p_role_families, '{}')) x
                                  where btrim(x) <> '' order by 1), '{}');
  v_regs text[] := coalesce(array(select distinct x from unnest(coalesce(p_regions, '{}')) x order by 1), '{}');
  v_work text[] := coalesce(array(select distinct x from unnest(coalesce(p_workplace_types, '{}')) x order by 1), '{}');
begin
  if not public.is_active_member() then
    raise exception 'Sign in to save your preferences' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(v_regs) x where x not in ('london', 'north_west', 'uk_remote', 'uk_other')) then
    raise exception 'Unknown location preference' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(v_work) x where x not in ('onsite', 'hybrid', 'remote')) then
    raise exception 'Unknown work arrangement' using errcode = '22023';
  end if;
  if cardinality(v_fams) > 30 or exists (
       select 1 from unnest(v_fams) x where not exists (select 1 from public.role_families f where f.name = x and f.enabled)) then
    raise exception 'Unknown category' using errcode = '22023';
  end if;

  insert into public.fellow_preferences (user_id, role_families, regions, workplace_types, updated_at)
  values (auth.uid(), v_fams, v_regs, v_work, now())
  on conflict (user_id) do update
    set role_families = excluded.role_families, regions = excluded.regions,
        workplace_types = excluded.workplace_types, updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;

-- Categories a Fellow can choose from (role_families is admin-only to read).
create or replace function public.fellow_preference_options()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_active_member() then
    raise exception 'Sign in to save your preferences' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'role_families', coalesce((select jsonb_agg(f.name order by f.sort_order nulls last, f.name)
                               from public.role_families f where f.enabled), '[]'::jsonb),
    'regions', '["london", "north_west", "uk_remote", "uk_other"]'::jsonb,
    'workplace_types', '["onsite", "hybrid", "remote"]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Feedback on opportunity quality
-- ---------------------------------------------------------------------------

create table public.job_feedback (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  job_id     uuid not null references public.jobs (id) on delete cascade,
  rating     text not null check (rating in ('good_fit', 'not_relevant')),
  reason     text check (reason in ('too_senior', 'wrong_location', 'wrong_field', 'poor_advert', 'other')),
  comment    text check (char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, job_id)
);
create index job_feedback_job_idx on public.job_feedback (job_id);

alter table public.job_feedback enable row level security;
revoke all on public.job_feedback from anon, authenticated;
grant select on public.job_feedback to authenticated;
grant all on public.job_feedback to service_role;

create policy "job_feedback: own rows" on public.job_feedback
  for select to authenticated
  using (user_id = auth.uid() and public.is_active_member());

create or replace function public.fellow_rate_job(p_job_id uuid, p_rating text, p_reason text default null,
                                                  p_comment text default null)
returns public.job_feedback
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row     public.job_feedback;
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
begin
  if not public.is_active_member() then
    raise exception 'Sign in to give feedback' using errcode = '42501';
  end if;
  if p_rating is null or p_rating not in ('good_fit', 'not_relevant') then
    raise exception 'Choose good fit or not relevant' using errcode = '22023';
  end if;
  if p_reason is not null and p_reason not in ('too_senior', 'wrong_location', 'wrong_field', 'poor_advert', 'other') then
    raise exception 'Unknown reason' using errcode = '22023';
  end if;
  if v_comment is not null and char_length(v_comment) > 500 then
    raise exception 'Use up to 500 characters' using errcode = '22023';
  end if;
  if not exists (select 1 from public.fellow_jobs f where f.id = p_job_id) then
    raise exception 'This role is no longer on the board' using errcode = 'P0002';
  end if;
  insert into public.job_feedback (user_id, job_id, rating, reason, comment)
  values (auth.uid(), p_job_id, p_rating, case when p_rating = 'not_relevant' then p_reason end, v_comment)
  on conflict (user_id, job_id) do update
    set rating = excluded.rating, reason = excluded.reason, comment = excluded.comment, updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: programme insights (aggregates only)
-- ---------------------------------------------------------------------------

-- p_days: the last N days; NULL = since the board started.
create or replace function public.admin_insights(p_days int default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := case when p_days is null then '-infinity'::timestamptz else now() - make_interval(days => p_days) end;
begin
  perform public.require_admin();
  if p_days is not null and (p_days < 1 or p_days > 3660) then
    raise exception 'Choose a period between 1 and 3660 days' using errcode = '22023';
  end if;

  return jsonb_build_object(
    'period_days', p_days,
    'totals', jsonb_build_object(
      'roles_discovered', (select count(*) from public.jobs
                           where first_seen_at >= v_from and closed_reason is distinct from 'duplicate'),
      'duplicates_linked', (select count(*) from public.jobs where first_seen_at >= v_from and closed_reason = 'duplicate'),
      'roles_approved', (select count(distinct job_id) from public.job_events where action = 'approved' and created_at >= v_from),
      'live_now', (select count(*) from public.fellow_jobs_admin_count()),
      'roles_saved', (select count(*) from public.job_saves where saved_at >= v_from),
      'applications_recorded', (select count(*) from public.job_applications where applied_at >= v_from),
      'interviews_secured', (select count(*) from public.job_applications where interviewing_at >= v_from),
      'offers', (select count(*) from public.job_applications where offer_at >= v_from),
      'unsuccessful', (select count(*) from public.job_applications
                       where status = 'unsuccessful' and coalesce(status_updated_at, applied_at) >= v_from),
      'engaged_fellows', (select count(distinct u) from (
                            select user_id u from public.job_saves where saved_at >= v_from
                            union select user_id from public.job_applications where applied_at >= v_from
                            union select user_id from public.job_feedback where updated_at >= v_from) e),
      'active_fellows', (select count(*) from public.profiles where role = 'fellow' and status = 'active'),
      'feedback_good_fit', (select count(*) from public.job_feedback where rating = 'good_fit' and updated_at >= v_from),
      'feedback_not_relevant', (select count(*) from public.job_feedback where rating = 'not_relevant' and updated_at >= v_from),
      'open_reports', (select count(*) from public.job_reports where resolved_at is null)
    ),
    'not_relevant_reasons', coalesce((
      select jsonb_object_agg(coalesce(reason, 'unspecified'), n) from (
        select reason, count(*) n from public.job_feedback
        where rating = 'not_relevant' and updated_at >= v_from group by reason) r), '{}'::jsonb),
    'by_category', coalesce((
      select jsonb_agg(jsonb_build_object('category', c, 'approved', ap, 'saved', sv, 'applications', a, 'interviews', i)
                       order by ap desc, a desc, c)
      from (
        select c, sum(ap)::int ap, sum(sv)::int sv, sum(a)::int a, sum(i)::int i
        from (
          select coalesce(j.role_family, 'Uncategorised') c, 1 ap, 0 sv, 0 a, 0 i
          from public.jobs j
          where j.closed_reason is distinct from 'duplicate'
            and exists (select 1 from public.job_events e
                        where e.job_id = j.id and e.action = 'approved' and e.created_at >= v_from)
          union all
          select coalesce(j.role_family, 'Uncategorised'), 0, 1, 0, 0
          from public.job_saves s join public.jobs j on j.id = s.job_id where s.saved_at >= v_from
          union all
          select coalesce(j.role_family, 'Uncategorised'), 0, 0, 1, 0
          from public.job_applications x join public.jobs j on j.id = x.job_id where x.applied_at >= v_from
          union all
          select coalesce(j.role_family, 'Uncategorised'), 0, 0, 0, 1
          from public.job_applications x join public.jobs j on j.id = x.job_id where x.interviewing_at >= v_from
        ) u
        group by c
      ) t), '[]'::jsonb),
    'weekly', coalesce((
      select jsonb_agg(jsonb_build_object(
               'week', to_char(w, 'YYYY-MM-DD'),
               'discovered', (select count(*) from public.jobs where first_seen_at >= w and first_seen_at < w + interval '7 days'
                                and closed_reason is distinct from 'duplicate'),
               'approved', (select count(distinct job_id) from public.job_events
                             where action = 'approved' and created_at >= w and created_at < w + interval '7 days'),
               'applications', (select count(*) from public.job_applications where applied_at >= w and applied_at < w + interval '7 days'),
               'interviews', (select count(*) from public.job_applications where interviewing_at >= w and interviewing_at < w + interval '7 days'))
             order by w)
      from generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()), interval '7 days') w),
      '[]'::jsonb)
  );
end;
$$;

-- Live roles on the Fellow board, counted without a member session (admin_insights runs as an admin, and
-- fellow_jobs filters on is_active_member(), which admins satisfy; this keeps the count independent of it).
create or replace function public.fellow_jobs_admin_count()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.jobs where status = 'published' and (deadline is null or deadline >= current_date);
$$;

-- ---------------------------------------------------------------------------
-- Admin: activity log
-- ---------------------------------------------------------------------------

-- Who did what to which role, newest first. System events (discovered, expired, reopened) are included only
-- when asked for. p_before pages back through older events.
create or replace function public.admin_activity_log(
  p_limit int default 100, p_before timestamptz default null, p_include_system boolean default false
)
returns table (
  id          bigint,
  created_at  timestamptz,
  action      text,
  from_status text,
  to_status   text,
  note        text,
  details     jsonb,
  job_id      uuid,
  job_title   text,
  company     text,
  actor_id    uuid,
  actor_name  text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
    select e.id, e.created_at, e.action, e.from_status, e.to_status, e.note,
           case when e.action = 'edited' then coalesce(e.details, '{}'::jsonb) - 'raw' else e.details end,
           j.id, j.title, j.company, e.actor_id,
           coalesce(nullif(btrim(p.full_name), ''), p.email, case when e.actor_id is null then 'Discovery' end)
    from public.job_events e
    join public.jobs j on j.id = e.job_id
    left join public.profiles p on p.id = e.actor_id
    where (p_include_system or e.actor_id is not null)
      and (p_before is null or e.created_at < p_before)
    order by e.created_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: system health (discovery)
-- ---------------------------------------------------------------------------

-- Problems worth a banner: the latest run failed or partly failed, scheduled discovery has not completed in
-- the last 30 hours (it runs daily at 06:17 UTC), or a run has been stuck for over 2 hours.
create or replace function public.admin_system_health()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_last      public.discovery_runs;
  v_sched_ok  timestamptz;
  v_problems  jsonb := '[]'::jsonb;
begin
  perform public.require_admin();
  select * into v_last from public.discovery_runs order by requested_at desc limit 1;
  select max(coalesce(finished_at, requested_at)) into v_sched_ok
  from public.discovery_runs where trigger = 'schedule' and status in ('completed', 'partial_failure');

  if v_last.id is not null and v_last.status = 'failed' then
    v_problems := v_problems || jsonb_build_object('kind', 'run_failed', 'severity', 'error',
      'message', 'The latest discovery run failed', 'detail', left(v_last.error, 500), 'run_id', v_last.id,
      'at', coalesce(v_last.finished_at, v_last.requested_at), 'github_run_url', v_last.github_run_url);
  elsif v_last.id is not null and v_last.status = 'partial_failure' then
    v_problems := v_problems || jsonb_build_object('kind', 'sources_failed', 'severity', 'warning',
      'message', 'Some sources failed in the latest discovery run', 'run_id', v_last.id,
      'at', coalesce(v_last.finished_at, v_last.requested_at),
      'sources', coalesce((select jsonb_agg(jsonb_build_object('name', s.name, 'error', left(rs.error, 300)) order by s.name)
                           from public.discovery_run_sources rs join public.sources s on s.id = rs.source_id
                           where rs.run_id = v_last.id and rs.status = 'failed'), '[]'::jsonb));
  end if;
  if v_last.id is not null and v_last.status in ('queued', 'running') and v_last.requested_at < now() - interval '2 hours' then
    v_problems := v_problems || jsonb_build_object('kind', 'run_stuck', 'severity', 'warning',
      'message', 'A discovery run has not finished after 2 hours', 'run_id', v_last.id, 'at', v_last.requested_at,
      'github_run_url', v_last.github_run_url);
  end if;
  if v_sched_ok is null or v_sched_ok < now() - interval '30 hours' then
    v_problems := v_problems || jsonb_build_object('kind', 'schedule_missed', 'severity', 'warning',
      'message', 'Scheduled daily discovery has not completed in the last 30 hours',
      'detail', 'Check the Discovery workflow in GitHub Actions (schedules pause after 60 days without commits).',
      'at', v_sched_ok);
  end if;

  return jsonb_build_object(
    'ok', jsonb_array_length(v_problems) = 0,
    'problems', v_problems,
    'last_run', case when v_last.id is null then null else jsonb_build_object(
      'id', v_last.id, 'status', v_last.status, 'trigger', v_last.trigger,
      'requested_at', v_last.requested_at, 'finished_at', v_last.finished_at) end,
    'last_scheduled_success_at', v_sched_ok);
end;
$$;

-- ---------------------------------------------------------------------------
-- Help and privacy: the programme's contact details
-- ---------------------------------------------------------------------------

-- Set by an administrator (Settings). Shown on the Help and Privacy pages, which are public, so the
-- contact details are readable without signing in. Nothing is shown until an administrator sets them.
create or replace function public.get_contact_info()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select value from public.app_settings where key = 'support_contact'), 'null'::jsonb);
$$;

create or replace function public.admin_set_contact_info(p_email text, p_name text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name  text := nullif(btrim(coalesce(p_name, '')), '');
  v_value jsonb;
begin
  perform public.require_admin();
  if v_email = '' then
    delete from public.app_settings where key = 'support_contact';
    return 'null'::jsonb;
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'Enter a valid email address' using errcode = '22023';
  end if;
  if v_name is not null and char_length(v_name) > 100 then
    raise exception 'Use up to 100 characters for the name' using errcode = '22023';
  end if;
  v_value := jsonb_build_object('email', v_email, 'name', v_name);
  insert into public.app_settings (key, value, description, updated_at, updated_by)
  values ('support_contact', v_value, 'Contact shown on the Help and Privacy pages', now(), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  return v_value;
end;
$$;

-- Fellows who are currently interviewing, so the programme team can support them.
-- Fellows are told on the Privacy page that recording an interview shares it with administrators.
create or replace function public.admin_list_interviews()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'user_id', p.id,
             'full_name', p.full_name,
             'email', p.email,
             'job_id', j.id,
             'title', j.title,
             'company', j.company,
             'apply_url', j.apply_url,
             'applied_at', a.applied_at,
             'interviewing_at', coalesce(a.interviewing_at, a.status_updated_at)
           ) order by coalesce(a.interviewing_at, a.status_updated_at) desc nulls last)
      from public.job_applications a
      join public.profiles p on p.id = a.user_id
      join public.jobs j on j.id = a.job_id
     where a.status = 'interviewing'
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

revoke execute on function public.fellow_set_application_status(uuid, text) from public, anon, authenticated;
revoke execute on function public.fellow_my_applications() from public, anon, authenticated;
revoke execute on function public.fellow_report_job(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.admin_list_reports(boolean) from public, anon, authenticated;
revoke execute on function public.admin_resolve_reports(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.fellow_set_preferences(text[], text[], text[]) from public, anon, authenticated;
revoke execute on function public.fellow_rate_job(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.fellow_preference_options() from public, anon, authenticated;
revoke execute on function public.admin_insights(int) from public, anon, authenticated;
revoke execute on function public.fellow_jobs_admin_count() from public, anon, authenticated;
revoke execute on function public.admin_activity_log(int, timestamptz, boolean) from public, anon, authenticated;
revoke execute on function public.admin_system_health() from public, anon, authenticated;
revoke execute on function public.get_contact_info() from public, anon, authenticated;
revoke execute on function public.admin_set_contact_info(text, text) from public, anon, authenticated;
revoke execute on function public.admin_list_interviews() from public, anon, authenticated;

grant execute on function public.fellow_set_application_status(uuid, text) to authenticated, service_role;
grant execute on function public.fellow_my_applications() to authenticated, service_role;
grant execute on function public.fellow_report_job(uuid, text, text) to authenticated, service_role;
grant execute on function public.fellow_set_preferences(text[], text[], text[]) to authenticated, service_role;
grant execute on function public.fellow_rate_job(uuid, text, text, text) to authenticated, service_role;
grant execute on function public.fellow_preference_options() to authenticated;
grant execute on function public.admin_list_reports(boolean) to authenticated;
grant execute on function public.admin_resolve_reports(uuid, text, text) to authenticated;
grant execute on function public.admin_insights(int) to authenticated;
grant execute on function public.admin_list_interviews() to authenticated;
grant execute on function public.admin_activity_log(int, timestamptz, boolean) to authenticated;
grant execute on function public.admin_system_health() to authenticated;
grant execute on function public.get_contact_info() to anon, authenticated;
grant execute on function public.admin_set_contact_info(text, text) to authenticated;
