-- Let Fellows sort the board by relevance without exposing the internal fit score (FR10).
--
-- Adds `relevance_rank` to fellow_jobs: 1 = most relevant live role, computed from the
-- admin-only fit score (ties: newest first). Only the order is exposed, never the score.
-- Security change to the Fellow view: covered by "fellow_jobs: relevance rank" in
-- supabase/tests/security.test.mjs. Columns may only be appended (create or replace view).

create or replace view public.fellow_jobs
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
  j.published_at,
  row_number() over (order by j.fit_score desc nulls last, j.published_at desc nulls last, j.id)::integer
    as relevance_rank
from public.jobs j
join public.sources s on s.id = j.source_id
where j.status = 'published'
  and (j.deadline is null or j.deadline >= current_date)
  and public.is_active_member();

comment on view public.fellow_jobs is
  'Published, unexpired jobs with public columns only. The only job data Fellows can read. '
  'relevance_rank exposes the order of the internal fit score, never the score itself.';

revoke all on public.fellow_jobs from anon, authenticated;
grant select on public.fellow_jobs to authenticated;
