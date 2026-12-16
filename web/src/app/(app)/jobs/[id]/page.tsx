import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { Badge } from "@/components/ui";
import {
  OPPORTUNITY_LABELS, REGION_LABELS, SENIORITY_LABELS, SPONSORSHIP_LABELS, WORKPLACE_LABELS, label,
} from "@/lib/backend/labels";
import { daysUntil, formatDate } from "@/lib/format";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadJob(id: string) {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("fellow_jobs").select("*").eq("id", id).maybeSingle();
  return data;
}

export async function generateMetadata({ params }: PageProps<"/jobs/[id]">): Promise<Metadata> {
  const job = await loadJob((await params).id);
  return { title: job ? `${job.title}${job.company ? ` at ${job.company}` : ""}` : "Opportunity" };
}

export default async function JobDetailPage({ params }: PageProps<"/jobs/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const job = await loadJob(id);
  if (!job) notFound();

  const days = daysUntil(job.deadline);
  const facts: [string, string][] = [
    ["Location", job.location ?? label(REGION_LABELS, job.region)],
    ["Region", label(REGION_LABELS, job.region)],
    ["Workplace", label(WORKPLACE_LABELS, job.workplace_type)],
    ["Opportunity type", label(OPPORTUNITY_LABELS, job.opportunity_type)],
    ["Level", label(SENIORITY_LABELS, job.seniority)],
    ["Salary", job.salary ?? "Not stated"],
    ["Posted", formatDate(job.posted_at)],
    ["Closing date", job.deadline ? formatDate(job.deadline) : "Not stated: apply soon"],
    ["Visa sponsorship", label(SPONSORSHIP_LABELS, job.sponsorship)],
  ];

  return (
    <article className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="min-w-0">
        <p className="mb-4 text-sm"><Link className="link" href="/jobs">← All opportunities</Link></p>
        <header className="mb-6">
          <div className="mb-2 flex flex-wrap gap-1.5">
            <Badge tone="brand">{label(OPPORTUNITY_LABELS, job.opportunity_type)}</Badge>
            {job.role_family ? <Badge>{job.role_family}</Badge> : null}
            {days !== null && days <= 10 ? <Badge tone="warn">Closes in {days} days</Badge> : null}
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{job.title}</h1>
          <p className="mt-1 text-ink-muted">{job.company ?? "Employer not stated"}</p>
          <a className="btn btn-primary mt-4 w-full lg:hidden" href={job.apply_url} target="_blank" rel="noopener noreferrer nofollow">
            Apply on employer site<span className="sr-only"> (opens in a new tab)</span> ↗
          </a>
        </header>

        {job.eligibility_notes ? (
          <section aria-labelledby="eligibility" className="card mb-6 border-info/30 bg-info-soft p-4">
            <h2 id="eligibility" className="mb-2 text-sm font-semibold text-info">Employer requirements</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {job.eligibility_notes.split("\n").map((line, i) => <li key={i}>{line}</li>)}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="about" className="card p-5">
          <h2 id="about" className="mb-3 text-lg font-semibold">About the role</h2>
          {job.description ? (
            <div className="whitespace-pre-line text-sm leading-relaxed text-ink">{job.description}</div>
          ) : (
            <p className="text-sm text-ink-muted">The full description is on the employer&apos;s page.</p>
          )}
        </section>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <div className="card p-5">
          <a className="btn btn-primary w-full" href={job.apply_url} target="_blank" rel="noopener noreferrer nofollow">
            Apply on employer site<span className="sr-only"> (opens in a new tab)</span> ↗
          </a>
          <p className="mt-2 text-xs text-ink-muted">
            You apply directly with the employer. Frontier Jobs does not collect CVs or applications.
          </p>
          {job.source_attribution ? (
            <p className="mt-2 text-xs text-ink-muted">Listing via {job.source_attribution}.</p>
          ) : null}
        </div>
        <dl className="card divide-y divide-line text-sm">
          {facts.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 px-4 py-2.5">
              <dt className="text-ink-muted">{k}</dt>
              <dd className="text-right font-medium">{v}</dd>
            </div>
          ))}
        </dl>
        {user.role === "admin" ? (
          <p className="text-sm"><Link className="link" href={`/admin/jobs/${job.id}`}>Open in admin →</Link></p>
        ) : null}
      </aside>
    </article>
  );
}
