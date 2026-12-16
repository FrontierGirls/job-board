import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { EmptyState, JobStatusBadge, Notice, PageHeader } from "@/components/ui";
import { CLOSED_REASON_LABELS, STATUS_LABELS, label } from "@/lib/backend/labels";
import { formatDate, searchTerm } from "@/lib/format";

export const metadata: Metadata = { title: "All jobs" };

const STATUSES = ["published", "pending", "rejected", "archived", "expired"] as const;
const PAGE_SIZE = 50;

export default async function AllJobsPage({ searchParams }: PageProps<"/admin/jobs">) {
  await requireAdmin();
  const sp = await searchParams;
  const status = typeof sp.status === "string" && (STATUSES as readonly string[]).includes(sp.status) ? sp.status : "published";
  const q = searchTerm(typeof sp.q === "string" ? sp.q : "");
  const page = Math.max(1, Number(sp.page) || 1);

  const supabase = await createClient();
  let query = supabase
    .from("jobs")
    .select("id, title, company, status, role_family, deadline, published_at, closed_reason, closed_at, first_seen_at, verification_status, source:sources(name)", { count: "exact" })
    .eq("status", status as (typeof STATUSES)[number])
    .is("hidden_at", null); // roles deleted from the portal stay in the database only
  if (q) query = query.or(`title.ilike.*${q}*,company.ilike.*${q}*`);
  const from = (page - 1) * PAGE_SIZE;
  const { data: jobs, count, error } = await query
    .order(status === "published" ? "published_at" : status === "expired" ? "closed_at" : "first_seen_at", { ascending: false, nullsFirst: false })
    .range(from, from + PAGE_SIZE - 1);
  const total = count ?? 0;
  const href = (p: number) => `?status=${status}${q ? `&q=${encodeURIComponent(q)}` : ""}${p > 1 ? `&page=${p}` : ""}`;

  return (
    <>
      <PageHeader
        title="All jobs"
        description="Every role the system has seen. Published roles are what Fellows see; expired roles are hidden automatically when a closing date passes or the source removes them."
        actions={<Link className="btn btn-secondary" href="/admin/jobs/new">Add a job manually</Link>}
      />
      <nav aria-label="Job status" className="mb-4 flex flex-wrap gap-2">
        {STATUSES.map((s) => (
          <Link key={s} href={`?status=${s}`} aria-current={s === status ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-sm ${s === status ? "border-brand bg-brand-soft font-semibold text-brand-strong" : "border-line bg-surface"}`}>
            {STATUS_LABELS[s]}
          </Link>
        ))}
      </nav>
      <form method="get" className="mb-4 flex items-end gap-2">
        <input type="hidden" name="status" value={status} />
        <div>
          <label className="label" htmlFor="q">Search</label>
          <input className="input" id="q" name="q" type="search" defaultValue={typeof sp.q === "string" ? sp.q : ""} />
        </div>
        <button className="btn btn-secondary" type="submit">Search</button>
        <p className="ml-auto text-sm text-ink-muted">{total} {label(STATUS_LABELS, status).toLowerCase()}</p>
      </form>

      {error ? <Notice tone="bad">{error.message}</Notice> : !jobs?.length ? (
        <EmptyState title={`No ${label(STATUS_LABELS, status).toLowerCase()} jobs`} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Role</th>
                <th scope="col">Status</th>
                <th scope="col">Closing date</th>
                <th scope="col">{status === "published" ? "Published" : status === "expired" ? "Expired" : "First seen"}</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td>
                    <Link className="font-semibold hover:text-brand hover:underline" href={`/admin/jobs/${job.id}`}>{job.title}</Link>
                    <p className="text-xs text-ink-muted">{job.company ?? "Company unknown"} · {job.source?.name}</p>
                  </td>
                  <td>
                    <JobStatusBadge status={job.status} />
                    {job.closed_reason ? <p className="mt-1 text-xs text-ink-muted">{label(CLOSED_REASON_LABELS, job.closed_reason)}</p> : null}
                    {job.status === "published" && job.verification_status === "uncertain" ? (
                      <p className="mt-1 text-xs text-warn">Published with documented uncertainty</p>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap text-sm">{formatDate(job.deadline)}</td>
                  <td className="whitespace-nowrap text-sm">
                    {formatDate(status === "published" ? job.published_at : status === "expired" ? job.closed_at : job.first_seen_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > PAGE_SIZE ? (
        <nav aria-label="Pagination" className="mt-4 flex justify-between text-sm">
          {page > 1 ? <Link className="btn btn-secondary" href={href(page - 1)}>← Previous</Link> : <span />}
          {from + PAGE_SIZE < total ? <Link className="btn btn-secondary" href={href(page + 1)}>Next →</Link> : <span />}
        </nav>
      ) : null}
    </>
  );
}
