import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { Badge, FlagBadges, JobStatusBadge, Notice } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { JobFields } from "@/components/job-fields";
import {
  CHECKLIST, CLOSED_REASON_LABELS, ELIGIBILITY_LABELS, OPPORTUNITY_LABELS, REGION_LABELS, SENIORITY_LABELS,
  SPONSORSHIP_LABELS, STATUS_LABELS, WORKPLACE_LABELS, label,
} from "@/lib/backend/labels";
import { daysUntil, formatDate, formatDateTime } from "@/lib/format";
import { approveJob, archiveJob, rejectJob, restoreJob, updateJob } from "../../actions";

export const metadata: Metadata = { title: "Review job" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ACTION_TEXT: Record<string, string> = {
  discovered: "Found by discovery",
  created: "Added manually",
  approved: "Approved and published",
  rejected: "Rejected",
  archived: "Removed from the board",
  restored: "Moved back to review",
  edited: "Edited",
  expired: "Expired automatically",
  reopened: "Listed again by the source; back to review",
};

export default async function AdminJobPage({ params, searchParams }: PageProps<"/admin/jobs/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const [{ data: job }, { data: events }, { data: families }] = await Promise.all([
    supabase.from("jobs").select("*, source:sources(name, key, connector, website, attribution)").eq("id", id).maybeSingle(),
    supabase.from("job_events").select("id, action, from_status, to_status, note, details, created_at, actor:profiles(full_name, email)")
      .eq("job_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("role_families").select("name").eq("enabled", true).order("sort_order"),
  ]);
  if (!job) notFound();

  const duplicate = job.possible_duplicate_of
    ? (await supabase.from("jobs").select("id, title, company, status, source:sources(name)").eq("id", job.possible_duplicate_of).maybeSingle()).data
    : null;

  const days = daysUntil(job.deadline);
  const canApprove = job.status !== "published";
  const canReject = job.status !== "rejected";
  const canArchive = job.status === "published" || job.status === "pending";
  const canRestore = ["rejected", "archived", "expired"].includes(job.status);
  const verification = (job.verification ?? {}) as { checklist?: Record<string, string>; note?: string; checked_at?: string };

  return (
    <>
      <p className="mb-4 text-sm"><Link className="link" href="/admin/review">← Review queue</Link></p>
      {sp.created === "1" ? <div className="mb-4"><Notice tone="ok">Added to the review queue. Complete the checklist to publish it.</Notice></div> : null}

      <header className="mb-6">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <JobStatusBadge status={job.status} />
          {job.closed_reason ? <Badge>{label(CLOSED_REASON_LABELS, job.closed_reason)}</Badge> : null}
          {job.fit_score != null ? <Badge tone="info" title="Internal only. Never shown to Fellows.">Fit score {job.fit_score}</Badge> : null}
          <FlagBadges flags={job.review_flags} />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{job.title}</h1>
        <p className="text-ink-muted">
          {job.company ?? "Company unknown"} · {job.location ?? label(REGION_LABELS, job.region)} ·{" "}
          {job.is_manual ? "Added manually" : `via ${job.source?.name ?? "unknown source"}`}
        </p>
        {job.status === "published" ? (
          <p className="mt-1 text-sm"><Link className="link" href={`/jobs/${job.id}`}>View as a Fellow →</Link></p>
        ) : null}
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="checks" className="card p-5">
            <h2 id="checks" className="mb-3 text-lg font-semibold">Automated checks</h2>
            <ul className="space-y-2 text-sm">
              <CheckRow ok={job.link_status === "ok"} warn={job.link_status !== "broken"}>
                Application link: {job.link_status === "ok" ? "responds" : job.link_status === "broken" ? "page not found" : job.link_status === "error" ? "could not be checked automatically" : "not checked yet"}
                {job.link_http_status ? ` (HTTP ${job.link_http_status})` : ""}
                {job.link_checked_at ? `, ${formatDateTime(job.link_checked_at)}` : ""}.{" "}
                <a className="link" href={job.apply_url} target="_blank" rel="noopener noreferrer">Open link ↗</a>
              </CheckRow>
              <CheckRow ok={job.employer_verified_hint === "employer_ats"} warn>
                {job.employer_verified_hint === "employer_ats"
                  ? "Listed on the employer's own job board."
                  : "Found on an aggregator or added manually: confirm the employer is real."}
              </CheckRow>
              <CheckRow ok={Boolean(job.posted_at)} warn>
                {job.posted_at ? `Posted ${formatDate(job.posted_at)}.` : "Posting date unknown. Check the advert."}
                {job.source_updated_at ? ` (Source last updated ${formatDate(job.source_updated_at)}; not used as the posting date.)` : ""}
              </CheckRow>
              <CheckRow ok={days !== null && days >= 7} warn={days === null}>
                {job.deadline
                  ? `Closes ${formatDate(job.deadline)} (${days} days)${job.deadline_source ? `, from ${job.deadline_source}` : ""}.`
                  : "No closing date stated."}
              </CheckRow>
              <CheckRow ok={job.uk_eligibility === "yes"} warn={job.uk_eligibility === "unknown"}>
                {label(ELIGIBILITY_LABELS, job.uk_eligibility)} · {label(REGION_LABELS, job.region)} · {label(WORKPLACE_LABELS, job.workplace_type)}
              </CheckRow>
              {duplicate ? (
                <CheckRow ok={false} warn>
                  Possible duplicate of <Link className="link" href={`/admin/jobs/${duplicate.id}`}>{duplicate.title}</Link>{" "}
                  ({duplicate.company}, {label(STATUS_LABELS, duplicate.status)}, via {duplicate.source?.name}). Distinct vacancies are fine; reject true duplicates.
                </CheckRow>
              ) : null}
            </ul>
          </section>

          <section aria-labelledby="details" className="card p-5">
            <h2 id="details" className="mb-3 text-lg font-semibold">Listing</h2>
            <dl className="mb-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
              <Fact k="Type" v={label(OPPORTUNITY_LABELS, job.opportunity_type)} />
              <Fact k="Level" v={label(SENIORITY_LABELS, job.seniority)} />
              <Fact k="Role family" v={job.role_family ?? "—"} />
              <Fact k="Salary" v={job.salary ?? "Not stated"} />
              <Fact k="Sponsorship" v={label(SPONSORSHIP_LABELS, job.sponsorship)} />
              <Fact k="First seen" v={formatDate(job.first_seen_at)} />
            </dl>
            {job.eligibility_notes ? (
              <div className="mb-4 rounded-lg bg-info-soft p-3 text-sm">
                <p className="mb-1 font-semibold text-info">Employer requirements (shown to Fellows)</p>
                <p className="whitespace-pre-line">{job.eligibility_notes}</p>
              </div>
            ) : null}
            <div className="max-h-96 overflow-y-auto whitespace-pre-line rounded-lg border border-line p-3 text-sm leading-relaxed">
              {job.description ?? "No description from the source."}
            </div>
            {job.locked_fields.length ? (
              <p className="mt-3 text-xs text-ink-muted">Edited by an admin (kept on future runs): {job.locked_fields.join(", ")}</p>
            ) : null}
          </section>

          <details className="card p-5">
            <summary className="cursor-pointer text-lg font-semibold">Edit details</summary>
            <ActionForm action={updateJob} className="mt-4 space-y-4">
              <input type="hidden" name="job_id" value={job.id} />
              <JobFields values={job} families={(families ?? []).map((f) => f.name)} />
              <SubmitButton>Save changes</SubmitButton>
            </ActionForm>
          </details>

          <section aria-labelledby="history" className="card p-5">
            <h2 id="history" className="mb-3 text-lg font-semibold">History</h2>
            <ol className="space-y-3 text-sm">
              {(events ?? []).map((e) => (
                <li key={e.id} className="border-l-2 border-line pl-3">
                  <p className="font-medium">{ACTION_TEXT[e.action] ?? e.action}</p>
                  <p className="text-xs text-ink-muted">
                    {formatDateTime(e.created_at)} · {e.actor ? (e.actor.full_name || e.actor.email) : "System"}
                  </p>
                  {e.note ? <p className="mt-1 text-ink">“{e.note}”</p> : null}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          {canApprove ? (
            <section aria-labelledby="approve" className="card p-5">
              <h2 id="approve" className="text-lg font-semibold">Approval checklist</h2>
              <p className="mb-3 text-xs text-ink-muted">Answer every item. If something is unclear, mark it uncertain and explain in the note.</p>
              <ActionForm action={approveJob} className="space-y-3">
                <input type="hidden" name="job_id" value={job.id} />
                {CHECKLIST.map((item) => (
                  <fieldset key={item.key} className="rounded-lg border border-line p-3">
                    <legend className="px-1 text-sm font-medium">{item.label}</legend>
                    <p className="mb-2 text-xs text-ink-muted">{item.help}</p>
                    <div className="flex gap-4 text-sm">
                      {["yes", "uncertain", "no"].map((v) => (
                        <label key={v} className="flex items-center gap-1.5">
                          <input type="radio" name={item.key} value={v} required /> {v === "yes" ? "Yes" : v === "no" ? "No" : "Uncertain"}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
                <div>
                  <label className="label" htmlFor="approve-note">Note (required if anything is uncertain)</label>
                  <textarea className="input min-h-16" id="approve-note" name="note" />
                </div>
                <SubmitButton className="btn btn-primary w-full" pendingText="Publishing…">Approve and publish</SubmitButton>
              </ActionForm>
            </section>
          ) : (
            <section className="card p-5 text-sm">
              <h2 className="mb-2 text-lg font-semibold">Published</h2>
              <p className="text-ink-muted">
                {formatDateTime(job.published_at)} · {job.verification_status === "uncertain" ? "with documented uncertainty" : "all checks confirmed"}
              </p>
              {verification.checklist ? (
                <ul className="mt-2 space-y-1">
                  {CHECKLIST.map((c) => (
                    <li key={c.key}>{verification.checklist?.[c.key] === "yes" ? "✓" : "?"} {c.label}</li>
                  ))}
                </ul>
              ) : null}
              {verification.note ? <p className="mt-2">“{verification.note}”</p> : null}
            </section>
          )}

          {canArchive && job.status === "published" ? (
            <ActionForm action={archiveJob} className="card space-y-2 p-5" confirm="Remove this role from the Fellows' board?">
              <h2 className="text-base font-semibold">Remove from board</h2>
              <input type="hidden" name="job_id" value={job.id} />
              <label className="label" htmlFor="archive-note">Reason (optional)</label>
              <input className="input" id="archive-note" name="note" placeholder="e.g. Role filled" />
              <SubmitButton className="btn btn-secondary w-full" pendingText="Removing…">Unpublish / archive</SubmitButton>
            </ActionForm>
          ) : null}

          {canReject ? (
            <ActionForm action={rejectJob} className="card space-y-2 p-5">
              <h2 className="text-base font-semibold">Reject</h2>
              <input type="hidden" name="job_id" value={job.id} />
              <input type="hidden" name="then" value={job.status === "pending" ? "queue" : ""} />
              <label className="label" htmlFor="reject-note">Reason (optional)</label>
              <input className="input" id="reject-note" name="note" placeholder="e.g. Senior role, not UK eligible" />
              <SubmitButton className="btn btn-danger w-full" pendingText="Rejecting…">Reject</SubmitButton>
            </ActionForm>
          ) : null}

          {canRestore ? (
            <ActionForm action={restoreJob} className="card space-y-2 p-5">
              <h2 className="text-base font-semibold">Send back to review</h2>
              <input type="hidden" name="job_id" value={job.id} />
              <SubmitButton className="btn btn-secondary w-full" pendingText="Restoring…">Move to review queue</SubmitButton>
            </ActionForm>
          ) : null}
        </aside>
      </div>
    </>
  );
}

function CheckRow({ ok, warn, children }: { ok: boolean; warn?: boolean; children: React.ReactNode }) {
  const icon = ok ? "✓" : warn ? "!" : "✕";
  const tone = ok ? "bg-ok-soft text-ok" : warn ? "bg-warn-soft text-warn" : "bg-bad-soft text-bad";
  const text = ok ? "Passed" : warn ? "Needs a human check" : "Problem";
  return (
    <li className="flex gap-2">
      <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-bold ${tone}`} aria-hidden="true">{icon}</span>
      <span><span className="sr-only">{text}: </span>{children}</span>
    </li>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-muted">{k}</dt>
      <dd className="font-medium">{v}</dd>
    </div>
  );
}
