import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Play, RefreshCw } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { EmptyState, Pill } from "@/components/app/job-ui";
import { Button } from "@/components/ui/button";
import {
  RUN_STATUS_LABELS,
  RUN_STATUS_TONE,
  TRIGGER_LABELS,
  droppedSummary,
  formatDateTime,
  formatDuration,
  isActiveRun,
  sourceErrorHint,
  type SourceCounts,
} from "@/lib/admin";
import type { Json, RunRow } from "@/lib/database.types";
import { errorMessage, functionErrorMessage } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

export type RunWithSources = RunRow & {
  requester: { full_name: string | null; email: string } | null;
  sources: {
    id: number;
    status: "success" | "failed" | "skipped";
    counts: Json;
    error: string | null;
    duration_ms: number | null;
    source: { name: string } | null;
  }[];
};

/** Same query as web/src/app/(app)/admin/runs/page.tsx. Polls while a run is queued or running. */
export function useRuns() {
  return useQuery({
    queryKey: ["admin", "runs"],
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("discovery_runs")
        .select(
          "*, requester:profiles(full_name, email), sources:discovery_run_sources(id, status, counts, error, duration_ms, source:sources(name))",
        )
        .order("requested_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as unknown as RunWithSources[];
    },
    refetchInterval: (q) =>
      (q.state.data ?? []).some((r) => isActiveRun(r.status)) ? 5000 : false,
  });
}

/**
 * When a run that was queued or running finishes, reload the review queue and summary (they are not
 * polled) and say how many new roles it found, so admins do not have to refresh the page.
 */
function useRefreshWhenRunsFinish(runs: RunWithSources[] | undefined) {
  const queryClient = useQueryClient();
  const watching = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!runs) return;
    const finished = runs.filter((r) => watching.current.has(r.id) && !isActiveRun(r.status));
    watching.current = new Set(runs.filter((r) => isActiveRun(r.status)).map((r) => r.id));
    if (finished.length === 0) return;
    queryClient.invalidateQueries({
      predicate: (q) => q.queryKey[0] === "admin" && q.queryKey[1] !== "runs",
    });
    for (const r of finished) {
      const added = Number((r.stats as { new?: number } | null)?.new ?? 0);
      const found =
        added > 0
          ? `${added} new role${added === 1 ? "" : "s"} in Review`
          : "no new roles this time";
      if (r.status === "completed") toast.success(`Discovery finished: ${found}.`);
      else if (r.status === "partial_failure")
        toast.warning(
          `Discovery finished with some sources failing: ${found}. See Discovery Runs.`,
          {
            duration: 10000,
          },
        );
      else toast.error("Discovery failed. See Discovery Runs for the reason.", { duration: 10000 });
    }
  }, [runs, queryClient]);
}

export function RunStatusPill({ status }: { status: string | null | undefined }) {
  if (!status) return null;
  return (
    <Pill className={cn("text-ink", RUN_STATUS_TONE[status] ?? "bg-muted")}>
      {RUN_STATUS_LABELS[status] ?? status}
    </Pill>
  );
}

/**
 * Starts a run through the trigger-discovery Edge Function: it queues the run with
 * admin_request_discovery_run() (admins only, one at a time) and starts the GitHub workflow.
 */
export function RunDiscoveryButton({ className }: { className?: string }) {
  const queryClient = useQueryClient();
  const runs = useRuns();
  const active = (runs.data ?? []).some((r) => isActiveRun(r.status));
  useRefreshWhenRunsFinish(runs.data);
  const mutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await getSupabase().functions.invoke("trigger-discovery", {
        method: "POST",
        body: {},
      });
      if (error) throw new Error(await functionErrorMessage(error));
      return data as { run: RunRow };
    },
    onSuccess: () =>
      toast.success("Discovery started. New roles will appear in Review when it finishes."),
    onError: (err) => toast.error(errorMessage(err), { duration: 10000 }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["admin"] }),
  });

  return (
    <Button
      onClick={() => mutation.mutate()}
      disabled={active || mutation.isPending}
      className={cn("rounded-full bg-aqua text-ink hover:bg-aqua/80", className)}
    >
      {active || mutation.isPending ? (
        <RefreshCw className="size-4 animate-spin" />
      ) : (
        <Play className="size-4" />
      )}
      {active ? "Discovery running…" : mutation.isPending ? "Starting…" : "Run Discovery Now"}
    </Button>
  );
}

export function RunsPanel() {
  const query = useRuns();
  if (query.isLoading) return <p className="text-sm text-muted-foreground">Loading runs…</p>;
  if (query.isError)
    return <EmptyState title="Could not load runs" body={errorMessage(query.error)} />;
  const runs = query.data ?? [];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-aqua/30 px-4 py-3 text-sm">
        <p>
          Discovery runs every day at 06:17 UTC and whenever you press Run Discovery Now. Each run
          checks every enabled source, keeps roles that meet the agreed criteria and adds new ones
          to Review. Runs never publish anything and never undo your decisions.
        </p>
        <RunDiscoveryButton />
      </div>
      {runs.length === 0 ? (
        <EmptyState
          title="No runs yet"
          body="Press Run Discovery Now, or wait for the daily run at 06:17 UTC."
        />
      ) : (
        <ul className="space-y-3">
          {runs.map((run) => (
            <RunCard key={run.id} run={run} />
          ))}
        </ul>
      )}
    </>
  );
}

function RunCard({ run }: { run: RunWithSources }) {
  const stats = (run.stats ?? {}) as Record<string, number | string>;
  const n = (k: string) => Number(stats[k] ?? 0);
  const expired = n("expired_missing") + n("expired_deadline") + n("expired_link");
  const failed = run.sources.filter((s) => s.status === "failed");
  const finished = run.status === "completed" || run.status === "partial_failure";

  return (
    <li className="rounded-2xl border bg-card p-4 shadow-card">
      <div className="flex flex-wrap items-center gap-2">
        <RunStatusPill status={run.status} />
        <span className="font-semibold">{formatDateTime(run.started_at ?? run.requested_at)}</span>
        <span className="text-sm text-muted-foreground">
          {TRIGGER_LABELS[run.trigger] ?? run.trigger}
          {run.requester ? ` by ${run.requester.full_name || run.requester.email}` : ""} ·{" "}
          {formatDuration(run.duration_seconds)}
        </span>
        {run.github_run_url && (
          <a
            className="ml-auto inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline"
            href={run.github_run_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Run log <ExternalLink className="size-3.5" />
          </a>
        )}
      </div>

      {finished && (
        <p className="mt-2 text-sm">
          <strong>{n("new")}</strong> new for review · {n("updated")} refreshed · {n("matched")}{" "}
          matched of {n("fetched")} fetched · {n("flagged")} flagged · {n("possible_duplicates")}{" "}
          possible duplicates
          {n("duplicates_linked")
            ? ` · ${n("duplicates_linked")} already listed (linked, not queued)`
            : ""}{" "}
          · {expired} expired
        </p>
      )}
      {stats["note"] ? <p className="mt-1 text-sm">{String(stats["note"])}</p> : null}
      {run.error && (
        <p className="mt-2 rounded-lg bg-bubblegum/25 px-3 py-2 text-sm whitespace-pre-line">
          {run.error}
        </p>
      )}
      {failed.length > 0 && (
        <p className="mt-2 text-sm">
          <strong>
            {failed.length} source{failed.length === 1 ? "" : "s"} failed:
          </strong>{" "}
          {failed.map((s) => s.source?.name ?? "Unknown").join(", ")}. Other sources were still
          processed.
        </p>
      )}

      {run.sources.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-medium">
            Per source ({run.sources.length})
          </summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="py-1.5 pr-3 font-medium">
                    Source
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">
                    Result
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">
                    Fetched
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">
                    Matched
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">
                    New
                  </th>
                  <th scope="col" className="py-1.5 font-medium">
                    Why others were skipped
                  </th>
                </tr>
              </thead>
              <tbody>
                {run.sources.map((rs) => {
                  const c = (rs.counts ?? {}) as SourceCounts;
                  return (
                    <tr key={rs.id} className="border-t align-top">
                      <td className="py-2 pr-3 font-medium">{rs.source?.name}</td>
                      <td className="py-2 pr-3">
                        <RunStatusPill status={rs.status} />
                        {rs.error && (
                          <p className="mt-1 max-w-xs text-xs">
                            {sourceErrorHint(rs.error) && (
                              <strong className="block">{sourceErrorHint(rs.error)}</strong>
                            )}
                            {rs.error}
                          </p>
                        )}
                      </td>
                      <td className="py-2 pr-3">{c.fetched ?? "—"}</td>
                      <td className="py-2 pr-3">{c.matched ?? "—"}</td>
                      <td className="py-2 pr-3">{c.new ?? "—"}</td>
                      <td className="py-2 text-xs text-muted-foreground">
                        {droppedSummary(c.dropped) || "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </li>
  );
}
