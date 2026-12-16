import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { Badge, EmptyState, Notice, PageHeader } from "@/components/ui";
import { OPPORTUNITY_LABELS, REGION_LABELS, WORKPLACE_LABELS, label } from "@/lib/backend/labels";
import { daysUntil, formatDate, relativeDays, searchTerm } from "@/lib/format";

export const metadata: Metadata = { title: "Job board" };

const PAGE_SIZE = 20;

type Filters = { q: string; region: string; family: string; type: string; workplace: string; sort: string; page: number };

function readFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  return {
    q: one("q"),
    region: one("region"),
    family: one("family"),
    type: one("type"),
    workplace: one("workplace"),
    sort: one("sort") === "closing" ? "closing" : "newest",
    page: Math.max(1, Number.parseInt(one("page") || "1", 10) || 1),
  };
}

function pageHref(f: Filters, page: number) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, page: String(page) })) {
    if (v && !(k === "page" && v === "1") && !(k === "sort" && v === "newest")) params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `/jobs?${qs}` : "/jobs";
}

export default async function JobsPage({ searchParams }: PageProps<"/jobs">) {
  await requireUser();
  const f = readFilters(await searchParams);
  const supabase = await createClient();

  const { data: options } = await supabase.rpc("get_job_filter_options");
  const opts = (options ?? {}) as Record<string, string[]>;

  let query = supabase
    .from("fellow_jobs")
    .select("id, title, company, location, region, workplace_type, opportunity_type, role_family, salary, posted_at, deadline, source_attribution, published_at", { count: "exact" });

  const q = searchTerm(f.q);
  if (q) query = query.or(`title.ilike.*${q}*,company.ilike.*${q}*,description.ilike.*${q}*,location.ilike.*${q}*`);
  if (f.region) query = query.eq("region", f.region as never);
  if (f.family) query = query.eq("role_family", f.family);
  if (f.type) query = query.eq("opportunity_type", f.type as never);
  if (f.workplace) query = query.eq("workplace_type", f.workplace as never);
  query = f.sort === "closing"
    ? query.order("deadline", { ascending: true, nullsFirst: false }).order("published_at", { ascending: false })
    : query.order("published_at", { ascending: false, nullsFirst: false }).order("posted_at", { ascending: false });

  const from = (f.page - 1) * PAGE_SIZE;
  const { data: jobs, count, error } = await query.range(from, from + PAGE_SIZE - 1);
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = Boolean(q || f.region || f.family || f.type || f.workplace);

  return (
    <>
      <PageHeader
        title="Opportunities"
        description="Roles in AI adoption, implementation, automation and digital transformation, checked by the Girls Talk team. Apply directly on the employer's site."
      />

      <form method="get" action="/jobs" className="card mb-6 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6" role="search" aria-label="Filter opportunities">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="q">Search</label>
          <input className="input" id="q" name="q" type="search" defaultValue={f.q} placeholder="Title, company or keyword" />
        </div>
        <FilterSelect id="region" label="Location" value={f.region} values={opts.regions} labels={REGION_LABELS} />
        <FilterSelect id="family" label="Role family" value={f.family} values={opts.role_families} />
        <FilterSelect id="type" label="Opportunity type" value={f.type} values={opts.opportunity_types} labels={OPPORTUNITY_LABELS} />
        <FilterSelect id="workplace" label="Workplace" value={f.workplace} values={opts.workplace_types} labels={WORKPLACE_LABELS} />
        <div>
          <label className="label" htmlFor="sort">Sort by</label>
          <select className="input" id="sort" name="sort" defaultValue={f.sort}>
            <option value="newest">Newest first</option>
            <option value="closing">Closing soonest</option>
          </select>
        </div>
        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-5">
          <button className="btn btn-primary" type="submit">Apply filters</button>
          {filtered ? <Link className="btn btn-secondary" href="/jobs">Clear</Link> : null}
          <p className="ml-auto text-sm text-ink-muted" aria-live="polite">
            {total} {total === 1 ? "opportunity" : "opportunities"}
          </p>
        </div>
      </form>

      {error ? (
        <Notice tone="bad">The job list could not load. Please refresh the page.</Notice>
      ) : !jobs?.length ? (
        <EmptyState title={filtered ? "No opportunities match these filters" : "No opportunities yet"}>
          {filtered ? "Try removing a filter or searching for a broader term." : "New roles are added every week after the team has checked them."}
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {jobs.map((job) => {
            const days = daysUntil(job.deadline);
            return (
              <li key={job.id} className="card p-4 transition-colors hover:border-brand/40">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold">
                      <Link className="hover:text-brand hover:underline" href={`/jobs/${job.id}`}>{job.title}</Link>
                    </h2>
                    <p className="text-sm text-ink-muted">
                      {job.company ?? "Employer not stated"} · {job.location ?? label(REGION_LABELS, job.region)}
                    </p>
                  </div>
                  {days !== null ? (
                    <Badge tone={days <= 10 ? "warn" : "neutral"}>Closes {formatDate(job.deadline)}</Badge>
                  ) : null}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Badge tone="brand">{label(OPPORTUNITY_LABELS, job.opportunity_type)}</Badge>
                  <Badge>{label(REGION_LABELS, job.region)}</Badge>
                  {job.workplace_type !== "unknown" ? <Badge>{label(WORKPLACE_LABELS, job.workplace_type)}</Badge> : null}
                  {job.role_family ? <Badge>{job.role_family}</Badge> : null}
                  {job.salary ? <Badge tone="ok">{job.salary}</Badge> : null}
                  <span className="ml-auto text-xs text-ink-muted">
                    Posted {relativeDays(job.posted_at ?? job.published_at)}
                    {job.source_attribution ? ` · via ${job.source_attribution}` : ""}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 ? (
        <nav aria-label="Pagination" className="mt-6 flex items-center justify-between text-sm">
          {f.page > 1 ? <Link className="btn btn-secondary" href={pageHref(f, f.page - 1)}>← Previous</Link> : <span />}
          <span className="text-ink-muted">Page {f.page} of {pages}</span>
          {f.page < pages ? <Link className="btn btn-secondary" href={pageHref(f, f.page + 1)}>Next →</Link> : <span />}
        </nav>
      ) : null}
    </>
  );
}

function FilterSelect({ id, label: text, value, values, labels }: {
  id: string; label: string; value: string; values?: string[]; labels?: Record<string, string>;
}) {
  const list = values ?? [];
  return (
    <div>
      <label className="label" htmlFor={id}>{text}</label>
      <select className="input" id={id} name={id} defaultValue={value}>
        <option value="">All</option>
        {list.map((v) => <option key={v} value={v}>{labels?.[v] ?? v}</option>)}
        {value && !list.includes(value) ? <option value={value}>{labels?.[value] ?? value}</option> : null}
      </select>
    </div>
  );
}
