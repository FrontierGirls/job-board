-- Weekly digest for human-reviewed email / WhatsApp updates (FR20, FR07 as proposed:
-- summaries are drafted for an admin to copy and send; nothing is sent automatically).
--
-- Returns the newly published roles that are still live on the Fellow board, in the
-- Fellow-safe column set (fellow_jobs), ranked by the internal fit score. The score is
-- used only for ordering and is not returned.

create or replace function public.admin_weekly_digest(
  p_since timestamptz default null,
  p_limit integer default 10
)
returns setof public.fellow_jobs
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();

  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'Limit must be between 1 and 50' using errcode = '22023';
  end if;

  return query
    select f.*
    from public.fellow_jobs f
    join public.jobs j on j.id = f.id
    where j.published_at >= coalesce(p_since, now() - interval '7 days')
    order by j.fit_score desc nulls last, j.published_at desc
    limit p_limit;
end;
$$;

revoke execute on function public.admin_weekly_digest(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.admin_weekly_digest(timestamptz, integer) to authenticated, service_role;
