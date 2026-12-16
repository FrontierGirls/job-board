-- One-click approval: an administrator's Approve publishes the role immediately.
--
-- Client decision (16 Dec 2026): remove the five-question approval checklist from the admin flow.
-- Publication still needs a signed-in administrator (require_admin) acting on one role; nothing
-- publishes automatically. admin_approve_job(p_job_id, '{}') or (p_job_id, null) now publishes
-- directly; a non-empty checklist is still validated exactly as before. Passed deadlines still
-- block publication.

create or replace function public.admin_approve_job(p_job_id uuid, p_checklist jsonb, p_note text default null)
returns public.jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job       public.jobs;
  v_from      text;
  v_key       text;
  v_val       text;
  v_uncertain boolean := false;
  v_required  text[] := array['employer_legitimate', 'application_link_works', 'role_is_live', 'deadline_valid', 'uk_eligible'];
  v_answers   jsonb := '{}'::jsonb;
begin
  perform public.require_admin();

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  v_from := v_job.status;

  if v_from = 'published' then
    raise exception 'This job is already published' using errcode = '22023';
  end if;
  if v_job.deadline is not null and v_job.deadline < current_date then
    raise exception 'The closing date has passed. Correct the deadline or reject the job.' using errcode = '22023';
  end if;

  -- One-click approval (client decision, 16 Dec 2026): an empty or missing checklist means the
  -- administrator approves the role as a whole. Clicking Approve is the human verification.
  if p_checklist is null or p_checklist = '{}'::jsonb then
    update public.jobs
    set status = 'published',
        published_at = now(),
        reviewed_at = now(),
        reviewed_by = auth.uid(),
        verification_status = 'verified',
        verification = jsonb_build_object(
          'method', 'admin_approval',
          'note', nullif(btrim(p_note), ''),
          'checked_at', now(),
          'checked_by', auth.uid()
        ),
        closed_reason = null,
        closed_at = null,
        missed_runs = 0
    where id = p_job_id
    returning * into v_job;
    perform public._log_job_event(p_job_id, 'approved', v_from, 'published', auth.uid(), p_note,
      jsonb_build_object('method', 'admin_approval'));
    return v_job;
  end if;

  -- A partial or full checklist is still validated (the web/ fallback admin sends one).
  foreach v_key in array v_required loop
    v_val := p_checklist ->> v_key;
    if v_val is null or v_val not in ('yes', 'uncertain') then
      raise exception 'Checklist item "%" must be answered yes or uncertain. If the answer is no, reject the job.', v_key
        using errcode = '22023';
    end if;
    if v_val = 'uncertain' then
      v_uncertain := true;
    end if;
    v_answers := v_answers || jsonb_build_object(v_key, v_val);
  end loop;

  if v_uncertain and coalesce(btrim(p_note), '') = '' then
    raise exception 'Add a note explaining the items marked uncertain' using errcode = '22023';
  end if;

  update public.jobs
  set status = 'published',
      published_at = now(),
      reviewed_at = now(),
      reviewed_by = auth.uid(),
      verification_status = case when v_uncertain then 'uncertain' else 'verified' end,
      verification = jsonb_build_object(
        'checklist', v_answers,
        'note', nullif(btrim(p_note), ''),
        'checked_at', now(),
        'checked_by', auth.uid()
      ),
      closed_reason = null,
      closed_at = null,
      missed_runs = 0
  where id = p_job_id
  returning * into v_job;

  perform public._log_job_event(p_job_id, 'approved', v_from, 'published', auth.uid(), p_note,
    jsonb_build_object('checklist', v_answers));
  return v_job;
end;
$$;

revoke execute on function public.admin_approve_job(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.admin_approve_job(uuid, jsonb, text) to authenticated;
