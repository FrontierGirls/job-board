import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ExternalLink, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Pill } from "@/components/app/job-ui";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDateTime } from "@/lib/admin";
import type { ActivityRow } from "@/lib/database.types";
import { errorMessage } from "@/lib/errors";
import { formatDate } from "@/lib/jobs";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

// Admin insights (20261217000200): programme reach and outcomes as totals only, Fellow reports,
// quality feedback, and who did what to which role. No individual Fellow's activity is shown.

type Insights = {
  period_days: number | null;
  totals: Record<
    | "roles_discovered"
    | "duplicates_linked"
    | "roles_approved"
    | "live_now"
    | "roles_saved"
    | "applications_recorded"
    | "interviews_secured"
    | "offers"
    | "unsuccessful"
    | "engaged_fellows"
    | "active_fellows"
    | "feedback_good_fit"
    | "feedback_not_relevant"
    | "open_reports",
    number
  >;
  not_relevant_reasons: Record<string, number>;
  by_category: {
    category: string;
    approved: number;
    saved: number;
    applications: number;
    interviews: number;
  }[];
  weekly: {
    week: string;
    discovered: number;
    approved: number;
    applications: number;
    interviews: number;
  }[];
};

const PERIODS: [string, string][] = [
  ["30", "Last 30 days"],
  ["90", "Last 90 days"],
  ["365", "Last 12 months"],
  ["all", "Since launch"],
];

const REASON_LABELS: Record<string, string> = {
  too_senior: "Too senior",
  wrong_location: "Wrong location",
  wrong_field: "Not their field",
  poor_advert: "Advert lacks detail",
  other: "Something else",
  unspecified: "No reason given",
};

function Section({
  title,
  description,
  children,
  action,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-[-0.02em]">{title}</h2>
          {description && (
            <p className="mt-0.5 text-sm leading-[1.7] text-muted-foreground">{description}</p>
          )}
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/**
 * One measure per week as a small bar chart (single series, so one colour and no legend).
 * Each bar has a hover/focus tooltip; the numbers are also in a table for screen readers.
 */
function WeeklyBars({
  title,
  weeks,
  value,
}: {
  title: string;
  weeks: Insights["weekly"];
  value: (w: Insights["weekly"][number]) => number;
}) {
  const max = Math.max(1, ...weeks.map(value));
  const total = weeks.reduce((n, w) => n + value(w), 0);
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover == null ? null : weeks[hover];
  return (
    <figure className="min-w-0 rounded-xl border border-border/70 p-3">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {shown ? `w/c ${formatDate(shown.week)}: ${value(shown)}` : `${total} in 12 weeks`}
        </span>
      </figcaption>
      <div aria-hidden className="mt-3 flex h-24 items-end gap-[2px] border-b border-border">
        {weeks.map((w, i) => (
          <div
            key={w.week}
            className="group flex h-full flex-1 items-end"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <div
              className={cn(
                "w-full rounded-t-[4px] bg-ink/80 transition-opacity duration-200",
                hover != null && hover !== i && "opacity-40",
              )}
              style={{ height: value(w) ? `${Math.max(4, (value(w) / max) * 100)}%` : "0%" }}
            />
          </div>
        ))}
      </div>
      <div aria-hidden className="mt-1 flex justify-between text-[0.6875rem] text-muted-foreground">
        <span>{weeks[0] ? formatDate(weeks[0].week) : ""}</span>
        <span>This week</span>
      </div>
      <table className="sr-only">
        <caption>{title} per week</caption>
        <thead>
          <tr>
            <th scope="col">Week commencing</th>
            <th scope="col">{title}</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w.week}>
              <td>{formatDate(w.week)}</td>
              <td>{value(w)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function Performance() {
  const [period, setPeriod] = useState("90");
  const query = useQuery({
    queryKey: ["admin", "insights", period],
    queryFn: async (): Promise<Insights> => {
      const { data, error } = await getSupabase().rpc("admin_insights", {
        p_days: period === "all" ? null : Number(period),
      });
      if (error) throw error;
      return data as unknown as Insights;
    },
  });
  const d = query.data;
  const t = d?.totals;
  const feedbackTotal = t ? t.feedback_good_fit + t.feedback_not_relevant : 0;
  const reasons = Object.entries(d?.not_relevant_reasons ?? {}).sort((a, b) => b[1] - a[1]);

  return (
    <Section
      title="Opportunity performance"
      action={
        <Select value={period} onValueChange={setPeriod}>
          <SelectTrigger className="h-9 w-auto rounded-full" aria-label="Period">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PERIODS.map(([v, l]) => (
              <SelectItem key={v} value={v}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    >
      {query.isError ? (
        <p className="text-sm text-destructive">{errorMessage(query.error)}</p>
      ) : !t || !d ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {(
              [
                [
                  "Roles discovered",
                  t.roles_discovered,
                  `${t.duplicates_linked} duplicates linked`,
                  "bg-aqua",
                ],
                [
                  "Roles approved",
                  t.roles_approved,
                  `${t.live_now} live on the board now`,
                  "bg-spring",
                ],
                [
                  "Roles saved",
                  t.roles_saved,
                  `${t.engaged_fellows} of ${t.active_fellows} Fellows engaged`,
                  "bg-sunshine",
                ],
                [
                  "Applications recorded",
                  t.applications_recorded,
                  `${t.unsuccessful} unsuccessful so far`,
                  "bg-bubblegum",
                ],
                [
                  "Interviews secured",
                  t.interviews_secured,
                  `${t.offers} ${t.offers === 1 ? "offer" : "offers"}`,
                  "bg-ink",
                ],
              ] as const
            ).map(([label, value, sub, tone]) => (
              <div
                key={label}
                className="relative overflow-hidden rounded-2xl border bg-card p-4 shadow-card"
              >
                <span className={cn("absolute inset-x-0 top-0 h-1.5", tone)} />
                <p className="text-xs font-medium text-muted-foreground sm:text-sm">{label}</p>
                <p className="mt-2 font-display text-3xl font-bold tracking-[-0.03em] sm:text-4xl">
                  {value}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <WeeklyBars title="Discovered" weeks={d.weekly} value={(w) => w.discovered} />
            <WeeklyBars title="Approved" weeks={d.weekly} value={(w) => w.approved} />
            <WeeklyBars title="Applications" weeks={d.weekly} value={(w) => w.applications} />
            <WeeklyBars title="Interviews" weeks={d.weekly} value={(w) => w.interviews} />
          </div>

          <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold">By category</h3>
              {d.by_category.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">No activity in this period.</p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-muted-foreground">
                        <th scope="col" className="py-1.5 pr-3 font-medium">
                          Category
                        </th>
                        <th scope="col" className="py-1.5 pr-3 text-right font-medium">
                          Approved
                        </th>
                        <th scope="col" className="py-1.5 pr-3 text-right font-medium">
                          Saved
                        </th>
                        <th scope="col" className="py-1.5 pr-3 text-right font-medium">
                          Applications
                        </th>
                        <th scope="col" className="py-1.5 text-right font-medium">
                          Interviews
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.by_category.map((c) => (
                        <tr key={c.category} className="border-t border-border/60">
                          <th scope="row" className="py-1.5 pr-3 text-left font-medium">
                            {c.category}
                          </th>
                          <td className="py-1.5 pr-3 text-right tabular-nums">{c.approved}</td>
                          <td className="py-1.5 pr-3 text-right tabular-nums">{c.saved}</td>
                          <td className="py-1.5 pr-3 text-right tabular-nums">{c.applications}</td>
                          <td className="py-1.5 text-right tabular-nums">{c.interviews}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div>
              <h3 className="text-sm font-semibold">Fellow feedback on role quality</h3>
              {feedbackTotal === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  No feedback in this period yet. Fellows can rate any role from its details panel.
                </p>
              ) : (
                <>
                  <p className="mt-2 text-sm">
                    <span className="font-display text-2xl font-bold">
                      {Math.round((t.feedback_good_fit / feedbackTotal) * 100)}%
                    </span>{" "}
                    rated a good fit ({t.feedback_good_fit} of {feedbackTotal})
                  </p>
                  {reasons.length > 0 && (
                    <>
                      <p className="mt-3 text-xs font-medium text-muted-foreground">
                        Why roles were not relevant
                      </p>
                      <ul className="mt-1 space-y-1 text-sm">
                        {reasons.map(([r, n]) => (
                          <li key={r} className="flex justify-between gap-3">
                            <span>{REASON_LABELS[r] ?? r}</span>
                            <span className="tabular-nums">{n}</span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}

type ReportGroup = {
  job_id: string;
  title: string;
  company: string | null;
  status: string;
  apply_url: string;
  link_status: string;
  open: number;
  reasons: string[];
  notes: string[];
  latest_at: string;
  resolution: string | null;
};
const REPORT_LABELS: Record<string, string> = {
  broken_link: "Broken link",
  outdated: "Closed or outdated",
  inaccurate: "Details wrong",
  other: "Other",
};

function Reports({ onOpenJob }: { onOpenJob: (id: string) => void }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["admin", "reports"],
    queryFn: async (): Promise<ReportGroup[]> => {
      const { data, error } = await getSupabase().rpc("admin_list_reports", {
        p_include_resolved: false,
      });
      if (error) throw error;
      return (data ?? []) as unknown as ReportGroup[];
    },
  });
  const resolve = useMutation({
    mutationFn: async (v: { jobId: string; resolution: "fixed" | "removed" | "no_issue" }) => {
      const { error } = await getSupabase().rpc("admin_resolve_reports", {
        p_job_id: v.jobId,
        p_resolution: v.resolution,
        p_note: null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Report closed");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const items = query.data ?? [];
  return (
    <Section title={`Reports from Fellows${items.length ? ` (${items.length})` : ""}`}>
      {query.isError ? (
        <p className="text-sm text-destructive">{errorMessage(query.error)}</p>
      ) : query.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No open reports.</p>
      ) : (
        <ul className="grid gap-3">
          {items.map((r) => (
            <li key={r.job_id} className="rounded-xl border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onOpenJob(r.job_id)}
                    className="text-left font-medium underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none active:opacity-70"
                  >
                    {r.title}
                  </button>
                  <p className="text-sm text-muted-foreground">
                    {r.company ?? "Employer not stated"} · last report {formatDate(r.latest_at)}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Pill className="bg-bubblegum/40 text-ink">
                      {r.open} {r.open === 1 ? "report" : "reports"}
                    </Pill>
                    {r.reasons.map((x) => (
                      <Pill key={x} className="bg-muted text-ink">
                        {REPORT_LABELS[x] ?? x}
                      </Pill>
                    ))}
                    {r.link_status !== "unchecked" && (
                      <Pill className="border border-border bg-card text-muted-foreground">
                        Link check: {r.link_status}
                      </Pill>
                    )}
                  </div>
                  {r.notes.length > 0 && (
                    <ul className="mt-2 space-y-1 text-sm">
                      {r.notes.slice(0, 3).map((n, i) => (
                        <li key={i} className="border-l-2 border-border pl-2 text-muted-foreground">
                          {n}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline" className="rounded-full">
                    <a href={r.apply_url} target="_blank" rel="noopener noreferrer">
                      Check advert
                      <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-full"
                    disabled={resolve.isPending}
                    onClick={() => resolve.mutate({ jobId: r.job_id, resolution: "fixed" })}
                  >
                    Fixed
                  </Button>
                  {r.status !== "published" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-full"
                      disabled={resolve.isPending}
                      onClick={() => resolve.mutate({ jobId: r.job_id, resolution: "removed" })}
                    >
                      Removed
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="rounded-full"
                    disabled={resolve.isPending}
                    onClick={() => resolve.mutate({ jobId: r.job_id, resolution: "no_issue" })}
                  >
                    No issue
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

const ACTION_LABELS: Record<string, string> = {
  discovered: "Discovered",
  created: "Added",
  approved: "Approved",
  rejected: "Rejected",
  archived: "Removed from the board",
  restored: "Returned to review",
  edited: "Edited",
  expired: "Expired",
  reopened: "Reopened",
  deleted: "Deleted from the portal",
};
const ACTION_TONES: Record<string, string> = {
  approved: "bg-spring text-ink",
  rejected: "bg-muted text-muted-foreground",
  archived: "bg-bubblegum/40 text-ink",
  deleted: "bg-bubblegum/40 text-ink",
  edited: "bg-aqua/60 text-ink",
  created: "bg-sunshine text-ink",
};

function editedFields(details: unknown): string | null {
  const changes = (details as { changes?: Record<string, unknown> } | null)?.changes;
  const keys = changes && typeof changes === "object" ? Object.keys(changes) : [];
  return keys.length ? keys.map((f) => f.replace(/_/g, " ")).join(", ") : null;
}

function ActivityLog({ onOpenJob }: { onOpenJob: (id: string) => void }) {
  const [system, setSystem] = useState(false);
  const [pages, setPages] = useState<ActivityRow[][]>([]);
  const query = useQuery({
    queryKey: ["admin", "activity", system],
    queryFn: async (): Promise<ActivityRow[]> => {
      const { data, error } = await getSupabase().rpc("admin_activity_log", {
        p_limit: 50,
        p_include_system: system,
      });
      if (error) throw error;
      return (data ?? []) as ActivityRow[];
    },
  });
  const more = useMutation({
    mutationFn: async (before: string) => {
      const { data, error } = await getSupabase().rpc("admin_activity_log", {
        p_limit: 50,
        p_before: before,
        p_include_system: system,
      });
      if (error) throw error;
      return (data ?? []) as ActivityRow[];
    },
    onSuccess: (rows) => setPages((p) => [...p, rows]),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const rows = [...(query.data ?? []), ...pages.flat()];
  const last = rows[rows.length - 1];
  const exhausted = (pages.length ? pages[pages.length - 1] : query.data)?.length !== 50;

  return (
    <Section
      title="Activity log"
      action={
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={system}
            onChange={(e) => {
              setPages([]);
              setSystem(e.target.checked);
            }}
            className="size-4 accent-[var(--ink)] focus-visible:outline-2 focus-visible:outline-ink"
          />
          Include automatic changes
        </label>
      }
    >
      {query.isError ? (
        <p className="text-sm text-destructive">{errorMessage(query.error)}</p>
      ) : query.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>
      ) : (
        <>
          <ol className="divide-y divide-border/60">
            {rows.map((e) => (
              <li key={e.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2.5 text-sm">
                <time
                  dateTime={e.created_at}
                  className="w-36 shrink-0 text-xs text-muted-foreground tabular-nums"
                >
                  {formatDateTime(e.created_at)}
                </time>
                <Pill className={ACTION_TONES[e.action] ?? "bg-muted text-ink"}>
                  {ACTION_LABELS[e.action] ?? e.action}
                </Pill>
                <span className="min-w-0 basis-full break-words sm:flex-1 sm:basis-0">
                  <button
                    type="button"
                    onClick={() => onOpenJob(e.job_id)}
                    className="text-left font-medium underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none active:opacity-70"
                  >
                    {e.job_title}
                  </button>
                  <span className="text-muted-foreground">
                    {e.company ? ` · ${e.company}` : ""} · by {e.actor_name ?? "a former admin"}
                  </span>
                  {e.action === "edited" && editedFields(e.details) && (
                    <span className="block text-xs text-muted-foreground">
                      Changed: {editedFields(e.details)}
                    </span>
                  )}
                  {e.note && (
                    <span className="block text-xs text-muted-foreground">“{e.note}”</span>
                  )}
                </span>
              </li>
            ))}
          </ol>
          {!exhausted && last && (
            <Button
              variant="outline"
              size="sm"
              className="mt-3 rounded-full"
              disabled={more.isPending}
              onClick={() => more.mutate(last.created_at)}
            >
              {more.isPending ? "Loading…" : "Show older"}
            </Button>
          )}
        </>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------- interviews

type InterviewRow = {
  user_id: string;
  full_name: string | null;
  email: string;
  job_id: string;
  title: string;
  company: string | null;
  apply_url: string;
  applied_at: string;
  interviewing_at: string | null;
};

/** Fellows who have recorded that they are interviewing, newest first. */
function Interviews({ onOpenJob }: { onOpenJob: (id: string) => void }) {
  const query = useQuery({
    queryKey: ["admin", "interviews"],
    queryFn: async (): Promise<InterviewRow[]> => {
      const { data, error } = await getSupabase().rpc("admin_list_interviews");
      if (error) throw error;
      return (data ?? []) as unknown as InterviewRow[];
    },
  });
  const items = query.data ?? [];
  return (
    <Section title={`Fellows interviewing${items.length ? ` (${items.length})` : ""}`}>
      {query.isError ? (
        <p className="text-sm text-destructive">{errorMessage(query.error)}</p>
      ) : query.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No Fellows are interviewing right now.</p>
      ) : (
        <ul className="divide-y">
          {items.map((r) => (
            <li
              key={`${r.user_id}-${r.job_id}`}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3"
            >
              <div className="min-w-0 flex-1 basis-56">
                <p className="break-words font-semibold">{r.full_name || r.email}</p>
                {r.full_name && (
                  <p className="break-all text-xs text-muted-foreground">{r.email}</p>
                )}
              </div>
              <div className="min-w-0 flex-1 basis-56">
                <button
                  type="button"
                  onClick={() => onOpenJob(r.job_id)}
                  className="rounded text-left text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink active:opacity-70"
                >
                  {r.title}
                </button>
                <p className="text-xs text-muted-foreground">
                  {r.company ?? "Employer not stated"}
                </p>
              </div>
              <Pill className="bg-aqua text-ink">
                Interviewing{r.interviewing_at ? ` since ${formatDate(r.interviewing_at)}` : ""}
              </Pill>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function InsightsTab({ onOpenJob }: { onOpenJob: (id: string) => void }) {
  return (
    <div className="grid gap-5">
      <Performance />
      <Interviews onOpenJob={onOpenJob} />
      <Reports onOpenJob={onOpenJob} />
      <ActivityLog onOpenJob={onOpenJob} />
    </div>
  );
}

// ---------------------------------------------------------------- system health

type Health = {
  ok: boolean;
  problems: {
    kind: string;
    severity: "error" | "warning";
    message: string;
    detail?: string | null;
    at?: string | null;
    github_run_url?: string | null;
    sources?: { name: string; error: string | null }[];
  }[];
};

/** Red banner on the admin page when scheduled discovery failed or has not run. */
export function HealthBanner({ onShowRuns }: { onShowRuns: () => void }) {
  const query = useQuery({
    queryKey: ["admin", "health"],
    queryFn: async (): Promise<Health> => {
      const { data, error } = await getSupabase().rpc("admin_system_health");
      if (error) throw error;
      return data as unknown as Health;
    },
    refetchInterval: 5 * 60_000,
  });
  const h = query.data;
  if (!h || h.ok) return null;
  const error = h.problems.some((p) => p.severity === "error");
  return (
    <div
      role="alert"
      className={cn(
        "mt-5 rounded-2xl border p-4 shadow-card",
        error ? "border-destructive/40 bg-destructive/10" : "border-sunshine bg-sunshine/35",
      )}
    >
      <div className="flex flex-wrap items-start gap-3">
        <AlertTriangle
          className={cn("mt-0.5 size-5 shrink-0", error ? "text-destructive" : "text-ink")}
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {error ? "Discovery needs attention" : "Discovery warning"}
          </p>
          <ul className="mt-1 space-y-1.5 text-sm">
            {h.problems.map((p) => (
              <li key={p.kind}>
                {p.message}
                {p.at
                  ? ` (${formatDateTime(p.at)})`
                  : p.kind === "schedule_missed"
                    ? " (never)"
                    : ""}
                .{p.detail && <span className="block text-muted-foreground">{p.detail}</span>}
                {p.sources && p.sources.length > 0 && (
                  <span className="block text-muted-foreground">
                    Failed: {p.sources.map((s) => s.name).join(", ")}
                  </span>
                )}
                {p.github_run_url && (
                  <a
                    href={p.github_run_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                  >
                    Run log
                    <ExternalLink className="size-3" aria-hidden />
                  </a>
                )}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="rounded-full bg-card" onClick={onShowRuns}>
            View runs
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="rounded-full"
            aria-label="Check again"
            disabled={query.isFetching}
            onClick={() => query.refetch()}
          >
            <RefreshCw className={cn("size-4", query.isFetching && "animate-spin")} aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );
}
