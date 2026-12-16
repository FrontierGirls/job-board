import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { Notice, PageHeader, RunStatusBadge, Stat } from "@/components/ui";
import { RunDiscoveryButton } from "@/components/run-discovery-button";
import { AutoRefresh } from "@/components/auto-refresh";
import { duration, formatDateTime } from "@/lib/format";
import type { RunRow } from "@/lib/backend/database.types";

export const metadata: Metadata = { title: "Admin overview" };

type Summary = {
  jobs_by_status: Record<string, number>;
  pending_flagged: number;
  live_on_board: number;
  published_last_7_days: number;
  expired_last_7_days: number;
  enabled_sources: number;
  fellows: number;
  admins: number;
  last_run: RunRow | null;
};

export default async function AdminHome() {
  const user = await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_dashboard_summary");
  const s = (data ?? {}) as unknown as Summary;
  const run = s.last_run;
  const running = run?.status === "queued" || run?.status === "running";
  const stats = (run?.stats ?? {}) as Record<string, number | string>;
  const pending = s.jobs_by_status?.pending ?? 0;

  return (
    <>
      <AutoRefresh active={running} />
      <PageHeader
        title={`Hello${user.full_name ? `, ${user.full_name.split(" ")[0]}` : ""}`}
        description="Weekly routine: run discovery (or let Monday's scheduled run happen), work through the review queue, and check the board."
      />

      {error ? <div className="mb-6"><Notice tone="bad">Could not load the summary: {error.message}</Notice></div> : null}
      {s.enabled_sources === 0 ? (
        <div className="mb-6">
          <Notice tone="warn">
            No sources are enabled yet, so discovery will find nothing. <Link className="link" href="/admin/sources">Check and enable sources</Link>.
          </Notice>
        </div>
      ) : null}

      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Waiting for review" value={pending} href="/admin/review" tone={pending ? "warn" : undefined} />
        <Stat label="Live on the board" value={s.live_on_board ?? 0} href="/jobs" />
        <Stat label="Published in 7 days" value={s.published_last_7_days ?? 0} />
        <Stat label="Expired in 7 days" value={s.expired_last_7_days ?? 0} href="/admin/jobs?status=expired" />
        <Stat label="Pending with flags" value={s.pending_flagged ?? 0} href="/admin/review?flagged=1" />
        <Stat label="Enabled sources" value={s.enabled_sources ?? 0} href="/admin/sources" />
        <Stat label="Active Fellows" value={s.fellows ?? 0} href="/admin/users" />
        <Stat label="Administrators" value={s.admins ?? 0} href="/admin/users" />
      </div>

      <section aria-labelledby="discovery" className="card p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 id="discovery" className="text-lg font-semibold">Discovery</h2>
            {run ? (
              <div className="mt-2 space-y-1 text-sm">
                <p className="flex items-center gap-2">Latest run <RunStatusBadge status={run.status} /></p>
                <p className="text-ink-muted">
                  {run.trigger === "schedule" ? "Scheduled" : run.trigger === "admin" ? "Started from this portal" : "Started from GitHub"} ·{" "}
                  {formatDateTime(run.started_at ?? run.requested_at)} · {duration(run.duration_seconds)}
                </p>
                {run.status !== "queued" && run.status !== "running" ? (
                  <p className="text-ink-muted">
                    {stats.new ?? 0} new · {stats.matched ?? 0} matched of {stats.fetched ?? 0} fetched · {stats.flagged ?? 0} flagged ·{" "}
                    {Number(stats.expired_missing ?? 0) + Number(stats.expired_deadline ?? 0) + Number(stats.expired_link ?? 0)} expired
                  </p>
                ) : null}
                {run.error ? <p className="text-bad">{run.error.split("\n")[0]}</p> : null}
                <p><Link className="link" href="/admin/runs">See all runs</Link></p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">No discovery runs yet.</p>
            )}
          </div>
          <RunDiscoveryButton disabled={running} />
        </div>
      </section>
    </>
  );
}
