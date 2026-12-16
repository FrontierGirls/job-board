import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { EmptyState, Notice, PageHeader, RunStatusBadge } from "@/components/ui";
import { RunDiscoveryButton } from "@/components/run-discovery-button";
import { AutoRefresh } from "@/components/auto-refresh";
import { duration, formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Discovery runs" };

const TRIGGER: Record<string, string> = { admin: "Admin portal", schedule: "Daily schedule", manual: "GitHub (manual)" };

export default async function RunsPage() {
  await requireAdmin();
  const supabase = await createClient();
  const { data: runs, error } = await supabase
    .from("discovery_runs")
    .select("*, requester:profiles(full_name, email), sources:discovery_run_sources(id, status, counts, error, duration_ms, source:sources(name))")
    .order("requested_at", { ascending: false })
    .limit(30);
  const active = (runs ?? []).some((r) => r.status === "queued" || r.status === "running");

  return (
    <>
      <AutoRefresh active={active} />
      <PageHeader
        title="Discovery runs"
        description="Each run fetches every enabled source, filters roles against the agreed criteria and adds new ones to the review queue. Runs are safe to repeat: they never create duplicates or undo decisions."
        actions={<RunDiscoveryButton disabled={active} />}
      />
      {error ? <Notice tone="bad">{error.message}</Notice> : !runs?.length ? (
        <EmptyState title="No runs yet">Use “Run discovery now”, or wait for the daily scheduled run (06:17 UTC).</EmptyState>
      ) : (
        <ul className="space-y-3">
          {runs.map((run) => {
            const stats = (run.stats ?? {}) as Record<string, number | string>;
            const expired = Number(stats.expired_missing ?? 0) + Number(stats.expired_deadline ?? 0) + Number(stats.expired_link ?? 0);
            return (
              <li key={run.id} className="card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <RunStatusBadge status={run.status} />
                  <span className="font-medium">{formatDateTime(run.started_at ?? run.requested_at)}</span>
                  <span className="text-sm text-ink-muted">
                    {TRIGGER[run.trigger] ?? run.trigger}
                    {run.requester ? ` by ${run.requester.full_name || run.requester.email}` : ""} · {duration(run.duration_seconds)}
                  </span>
                  {run.github_run_url ? (
                    <a className="link ml-auto text-sm" href={run.github_run_url} target="_blank" rel="noopener noreferrer">GitHub log ↗</a>
                  ) : null}
                </div>
                {run.status === "completed" || run.status === "partial_failure" ? (
                  <p className="mt-2 text-sm">
                    <strong>{stats.new ?? 0}</strong> new for review · {stats.updated ?? 0} refreshed · {stats.matched ?? 0} matched of{" "}
                    {stats.fetched ?? 0} fetched · {stats.flagged ?? 0} flagged · {stats.possible_duplicates ?? 0} possible duplicates · {expired} expired
                  </p>
                ) : null}
                {stats.note ? <p className="mt-1 text-sm text-warn">{String(stats.note)}</p> : null}
                {run.error ? <p className="mt-2 whitespace-pre-line text-sm text-bad">{run.error}</p> : null}
                {run.sources?.length ? (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm font-medium text-brand">Per source ({run.sources.length})</summary>
                    <div className="mt-2 overflow-x-auto">
                      <table className="table">
                        <thead>
                          <tr><th scope="col">Source</th><th scope="col">Result</th><th scope="col">Fetched</th><th scope="col">Matched</th><th scope="col">New</th><th scope="col">Why others were skipped</th></tr>
                        </thead>
                        <tbody>
                          {run.sources.map((rs) => {
                            const c = (rs.counts ?? {}) as Record<string, unknown>;
                            const dropped = (c.dropped ?? {}) as Record<string, number>;
                            return (
                              <tr key={rs.id}>
                                <td>{rs.source?.name}</td>
                                <td><RunStatusBadge status={rs.status} />{rs.error ? <p className="mt-1 max-w-xs text-xs text-bad">{rs.error}</p> : null}</td>
                                <td>{String(c.fetched ?? "—")}</td>
                                <td>{String(c.matched ?? "—")}</td>
                                <td>{String(c.new ?? "—")}</td>
                                <td className="text-xs text-ink-muted">
                                  {Object.entries(dropped).map(([k, v]) => `${k.replaceAll("_", " ")}: ${v}`).join(" · ") || "—"}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
