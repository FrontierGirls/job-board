import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { Badge, EmptyState, FlagBadges, Notice, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { REGION_LABELS, label } from "@/lib/backend/labels";
import { formatDate, relativeDays, searchTerm } from "@/lib/format";
import { rejectJob } from "../actions";

export const metadata: Metadata = { title: "Review queue" };

const PAGE_SIZE = 50;

export default async function ReviewPage({ searchParams }: PageProps<"/admin/review">) {
  await requireAdmin();
  const sp = await searchParams;
  const flaggedOnly = sp.flagged === "1";
  const q = searchTerm(typeof sp.q === "string" ? sp.q : "");
  const page = Math.max(1, Number(sp.page) || 1);

  const supabase = await createClient();
  let query = supabase
    .from("jobs")
    .select("id, title, company, location, region, role_family, fit_score, review_flags, posted_at, deadline, first_seen_at, is_manual, source:sources(name)", { count: "exact" })
    .eq("status", "pending");
  if (flaggedOnly) query = query.filter("review_flags", "neq", "{}");
  if (q) query = query.or(`title.ilike.*${q}*,company.ilike.*${q}*`);
  const from = (page - 1) * PAGE_SIZE;
  const { data: jobs, count, error } = await query
    .order("fit_score", { ascending: false, nullsFirst: false })
    .order("first_seen_at", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  const total = count ?? 0;

  return (
    <>
      <PageHeader
        title="Review queue"
        description="Every new role waits here until an administrator checks it. Highest internal fit score first (admins only; Fellows never see scores). Open a role to run the approval checklist, or reject obvious mismatches straight from the list."
        actions={<Link className="btn btn-secondary" href="/admin/jobs/new">Add a job manually</Link>}
      />

      <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="q">Search</label>
          <input className="input" id="q" name="q" type="search" defaultValue={typeof sp.q === "string" ? sp.q : ""} />
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="checkbox" name="flagged" value="1" defaultChecked={flaggedOnly} /> Flagged only
        </label>
        <button className="btn btn-secondary" type="submit">Filter</button>
        <p className="ml-auto pb-2 text-sm text-ink-muted">{total} waiting</p>
      </form>

      {error ? <Notice tone="bad">{error.message}</Notice> : !jobs?.length ? (
        <EmptyState title="Nothing to review">
          New roles appear here after each discovery run. <Link className="link" href="/admin">Run discovery</Link> or{" "}
          <Link className="link" href="/admin/jobs/new">add one manually</Link>.
        </EmptyState>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Score</th>
                <th scope="col">Role</th>
                <th scope="col">Where</th>
                <th scope="col">Dates</th>
                <th scope="col">Checks needed</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td className="font-mono text-sm">{job.fit_score ?? "—"}</td>
                  <td className="min-w-56">
                    <Link className="font-semibold hover:text-brand hover:underline" href={`/admin/jobs/${job.id}`}>{job.title}</Link>
                    <p className="text-xs text-ink-muted">
                      {job.company ?? "Company unknown"} · {job.role_family ?? "No family"} · {job.is_manual ? "Added manually" : job.source?.name}
                    </p>
                  </td>
                  <td className="text-xs">
                    <Badge>{label(REGION_LABELS, job.region)}</Badge>
                    <p className="mt-1 text-ink-muted">{job.location ?? ""}</p>
                  </td>
                  <td className="whitespace-nowrap text-xs text-ink-muted">
                    Posted {job.posted_at ? relativeDays(job.posted_at) : "?"}<br />
                    Closes {job.deadline ? formatDate(job.deadline) : "?"}
                  </td>
                  <td className="max-w-64"><FlagBadges flags={job.review_flags} /></td>
                  <td className="whitespace-nowrap text-right">
                    <div className="flex justify-end gap-2">
                      <Link className="btn btn-primary btn-sm" href={`/admin/jobs/${job.id}`}>Review</Link>
                      <ActionForm action={rejectJob}>
                        <input type="hidden" name="job_id" value={job.id} />
                        <input type="hidden" name="note" value="Rejected from the review queue" />
                        <SubmitButton className="btn btn-danger btn-sm" pendingText="…">Reject</SubmitButton>
                      </ActionForm>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > PAGE_SIZE ? (
        <nav aria-label="Pagination" className="mt-4 flex justify-between text-sm">
          {page > 1 ? <Link className="btn btn-secondary" href={`?page=${page - 1}${flaggedOnly ? "&flagged=1" : ""}`}>← Previous</Link> : <span />}
          {from + PAGE_SIZE < total ? <Link className="btn btn-secondary" href={`?page=${page + 1}${flaggedOnly ? "&flagged=1" : ""}`}>Next →</Link> : <span />}
        </nav>
      ) : null}
    </>
  );
}
