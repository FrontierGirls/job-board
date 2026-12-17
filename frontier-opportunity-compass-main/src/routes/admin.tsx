import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  Copy,
  Mail,
  MessageCircle,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { AppHeader } from "@/components/app/app-header";
import { RunDiscoveryButton, RunsPanel } from "@/components/app/discovery";
import { JobEditorDialog } from "@/components/app/job-editor";
import { EmptyState, FilterBar, JobSheet } from "@/components/app/job-ui";
import { DraftEditor } from "@/components/app/drafts";
import { AlsoListedOn } from "@/components/app/duplicates";
import { InsightsTab } from "@/components/app/insights";
import { DeleteJobsDialog, ModerationActions } from "@/components/app/moderation";
import { PeoplePanel } from "@/components/app/people";
import { PriorityEmployersPanel } from "@/components/app/priority-employers";
import { RequireAuth } from "@/components/app/require-auth";
import { ReviewList } from "@/components/app/review-list";
import { SettingsPanel } from "@/components/app/settings";
import { SourcesPanel } from "@/components/app/sources";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { RUN_STATUS_LABELS, formatDateTime } from "@/lib/admin";
import type { JobStatus } from "@/lib/database.types";
import { errorMessage } from "@/lib/errors";
import {
  ADMIN_COLUMNS,
  EMPTY_FILTERS,
  STATUS_LABELS,
  emailDraft,
  filterJobs,
  isDeletable,
  rankBySearch,
  sortJobs,
  filterOptions,
  fromAdminRow,
  whatsappDraft,
  type AdminJob,
  type BoardJob,
  type FellowJob,
  type Filters,
} from "@/lib/jobs";
import { useRoleFamilies } from "@/lib/role-families";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const TABS = [
  "review",
  "insights",
  "employers",
  "sources",
  "runs",
  "people",
  "settings",
  "weekly",
] as const;
type AdminTab = (typeof TABS)[number];

export const Route = createFileRoute("/admin")({
  validateSearch: (search: Record<string, unknown>): { tab?: AdminTab } => {
    const tab = TABS.find((t) => t === search["tab"]);
    return tab && tab !== "review" ? { tab } : {};
  },
  head: () => ({ meta: [{ title: "Admin — Frontier Jobs" }] }),
  component: () => (
    <RequireAuth admin>
      <AdminReview />
    </RequireAuth>
  ),
});

type DashboardSummary = {
  jobs_by_status: Partial<Record<JobStatus, number>>;
  pending_flagged: number;
  live_on_board: number;
  published_last_7_days: number;
  expired_last_7_days: number;
  enabled_sources: number;
  fellows: number;
  admins: number;
  last_run: { status: string; requested_at: string } | null;
};

const PRIMARY_TABS: [AdminTab, string][] = [
  ["review", "Review"],
  ["weekly", "Weekly Update"],
  ["insights", "Insights"],
];
const MANAGE_TABS: [AdminTab, string][] = [
  ["employers", "Priority Employers"],
  ["sources", "Sources"],
  ["runs", "Discovery Runs"],
  ["people", "People"],
  ["settings", "Settings"],
];

const STATUS_TABS: [JobStatus | "all", string][] = [
  ["pending", "To review"],
  ["published", "Live"],
  ["expired", "Expired"],
  ["archived", "Removed"],
  ["rejected", "Rejected"],
  ["all", "All"],
];

const STATUS_ORDER: Record<JobStatus, number> = {
  pending: 0,
  published: 1,
  expired: 2,
  archived: 3,
  rejected: 4,
};

/** Admins read `jobs` directly (RLS allows admins only); writes go through admin_* functions. */
async function fetchAdminJobs(): Promise<BoardJob[]> {
  // Roles an admin deleted from the portal stay in the database only (migration 0700). Read in
  // pages so the review lists keep working however many roles there are.
  const PAGE = 1000;
  const all: AdminJob[] = [];
  for (let from = 0; from < 20_000; from += PAGE) {
    const { data, error } = await getSupabase()
      .from("jobs")
      .select(ADMIN_COLUMNS)
      .is("hidden_at", null)
      .order("first_seen_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    all.push(...((data ?? []) as unknown as AdminJob[]));
    if (!data || data.length < PAGE) break;
  }
  const rows = all.map(fromAdminRow);
  return rows.sort(
    (a, b) =>
      STATUS_ORDER[a.status ?? "pending"] - STATUS_ORDER[b.status ?? "pending"] ||
      (b.fit_score ?? -1) - (a.fit_score ?? -1),
  );
}

async function fetchSummary(): Promise<DashboardSummary> {
  const { data, error } = await getSupabase().rpc("admin_dashboard_summary");
  if (error) throw error;
  return data as unknown as DashboardSummary;
}

function AdminReview() {
  // The review queue opens on roles waiting for a decision.
  const [filters, setFilters] = useState<Filters>({
    ...EMPTY_FILTERS,
    status: STATUS_LABELS.pending,
  });
  const [showFilters, setShowFilters] = useState(false);
  const [priorityOnly, setPriorityOnly] = useState(false);
  const [bulkDelete, setBulkDelete] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const tab: AdminTab = Route.useSearch().tab ?? "review";
  const navigate = useNavigate({ from: "/admin" });
  const setTab = (t: string) =>
    navigate({ search: t === "review" ? {} : { tab: t as AdminTab }, replace: true });

  const jobsQuery = useQuery({ queryKey: ["admin", "jobs"], queryFn: fetchAdminJobs });
  const summaryQuery = useQuery({ queryKey: ["admin", "summary"], queryFn: fetchSummary });

  const jobs = useMemo(() => jobsQuery.data ?? [], [jobsQuery.data]);
  const visible = useMemo(
    () =>
      rankBySearch(
        sortJobs(
          filterJobs(
            jobs.filter((j) => !priorityOnly || j.priority_employer_id),
            filters,
          ),
          filters.sort,
        ),
        filters.q,
      ),
    [jobs, filters, priorityOnly],
  );
  const families = useRoleFamilies();
  const options = useMemo(() => filterOptions(jobs, families.data ?? []), [jobs, families.data]);
  const open = jobs.find((j) => j.id === openId) ?? null;
  const s = summaryQuery.data;
  const counts = useMemo(() => {
    const c: Partial<Record<JobStatus, number>> = {};
    for (const j of jobs) if (j.status) c[j.status] = (c[j.status] ?? 0) + 1;
    return c;
  }, [jobs]);
  const pending = counts.pending ?? 0;
  const moreFilters =
    (["family", "location", "type", "workplace"] as const).filter((k) => filters[k] !== "All")
      .length + (filters.sort !== EMPTY_FILTERS.sort ? 1 : 0);
  const filtersNarrowed = moreFilters > 0 || filters.q.trim() !== "" || priorityOnly;
  const priorityCount = useMemo(
    () =>
      jobs.filter(
        (j) =>
          j.priority_employer_id &&
          (filters.status === "All" || STATUS_LABELS[j.status ?? "pending"] === filters.status),
      ).length,
    [jobs, filters.status],
  );

  return (
    <div className="min-h-screen">
      <AppHeader current="admin" />
      <main
        id="main-content"
        tabIndex={-1}
        className="focus:outline-none mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold sm:text-3xl">Admin</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {s?.last_run ? (
                <>
                  Last discovery run{" "}
                  <button
                    type="button"
                    onClick={() => setTab("runs")}
                    className={cn(
                      "rounded font-medium underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none",
                      s.last_run.status === "failed" || s.last_run.status === "partial_failure"
                        ? "text-destructive"
                        : "text-ink",
                    )}
                  >
                    {(RUN_STATUS_LABELS[s.last_run.status] ?? s.last_run.status).toLowerCase()}
                  </button>{" "}
                  {formatDateTime(s.last_run.requested_at)} · {s.enabled_sources} sources on
                </>
              ) : (
                "Review roles, run discovery and manage the platform."
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="rounded-full" onClick={() => setAdding(true)}>
              <Plus className="size-4" />
              Add Opportunity
            </Button>
            <RunDiscoveryButton />
          </div>
        </div>

        <Tabs value={tab} onValueChange={setTab} className="mt-6">
          <div className="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            <TabsList className="h-auto w-max justify-start gap-1 rounded-full p-1">
              {PRIMARY_TABS.map(([value, name]) => (
                <TabsTrigger key={value} value={value} className="gap-1.5 rounded-full px-4 py-1.5">
                  {name}
                  {value === "review" && pending > 0 && (
                    <span className="rounded-full bg-sunshine px-1.5 text-[11px] font-semibold text-ink">
                      {pending}
                    </span>
                  )}
                </TabsTrigger>
              ))}
              <span aria-hidden className="mx-1.5 h-5 w-px bg-border" />
              <span className="px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Manage
              </span>
              {MANAGE_TABS.map(([value, name]) => (
                <TabsTrigger
                  key={value}
                  value={value}
                  className="rounded-full px-3 py-1.5 text-[0.8125rem] text-muted-foreground"
                >
                  {name}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <TabsContent value="review" className="mt-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div
                className="-mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0"
                role="group"
                aria-label="Show roles by status"
              >
                {STATUS_TABS.map(([key, text]) => {
                  const active = filters.status === (key === "all" ? "All" : STATUS_LABELS[key]);
                  const n = key === "all" ? jobs.length : (counts[key] ?? 0);
                  return (
                    <Button
                      key={key}
                      size="sm"
                      variant="outline"
                      aria-pressed={active}
                      onClick={() =>
                        setFilters((f) => ({
                          ...f,
                          status: key === "all" ? "All" : STATUS_LABELS[key],
                        }))
                      }
                      className={cn(
                        "h-8 shrink-0 rounded-full",
                        active && "border-ink bg-ink text-white hover:bg-ink/90 hover:text-white",
                      )}
                    >
                      {text}
                      <span
                        className={cn("ml-1", active ? "text-white/70" : "text-muted-foreground")}
                      >
                        {n}
                      </span>
                    </Button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  aria-pressed={priorityOnly}
                  onClick={() => setPriorityOnly((v) => !v)}
                  className={cn(
                    "h-9 rounded-full",
                    priorityOnly && "border-ink bg-ink text-white hover:bg-ink/90 hover:text-white",
                  )}
                  title="Show only roles from the client's priority employers"
                >
                  <Star className={cn("size-4", priorityOnly && "fill-sunshine text-sunshine")} />
                  Priority Only
                  <span className={cn(priorityOnly ? "text-white/70" : "text-muted-foreground")}>
                    {priorityCount}
                  </span>
                </Button>
                <div className="relative order-first min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-auto lg:w-72">
                  <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={filters.q}
                    onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
                    placeholder="Search roles…"
                    aria-label="Search opportunities"
                    className="h-9 rounded-full pl-9"
                  />
                </div>
                <Button
                  variant="outline"
                  className={cn("h-9 rounded-full", moreFilters > 0 && "border-ink")}
                  aria-expanded={showFilters}
                  aria-controls="review-filters"
                  onClick={() => setShowFilters((v) => !v)}
                >
                  <SlidersHorizontal className="size-4" />
                  Filters
                  {moreFilters > 0 && (
                    <span className="rounded-full bg-aqua px-1.5 text-[11px] font-semibold text-ink">
                      {moreFilters}
                    </span>
                  )}
                </Button>
              </div>
            </div>
            {showFilters && (
              <div id="review-filters" className="mt-3">
                <FilterBar
                  filters={filters}
                  setFilters={setFilters}
                  options={{ ...options, status: Object.values(STATUS_LABELS) }}
                  showStatus={false}
                  showSearch={false}
                  showSort
                  familyLabel="Category"
                />
              </div>
            )}

            {jobsQuery.isError ? (
              <EmptyState
                title="Could not load roles"
                body={errorMessage(jobsQuery.error)}
                action={
                  <Button className="rounded-full" onClick={() => jobsQuery.refetch()}>
                    Try again
                  </Button>
                }
              />
            ) : jobsQuery.isLoading ? (
              <p className="mt-5 text-sm text-muted-foreground">Loading roles…</p>
            ) : visible.length === 0 ? (
              <div className="mt-4">
                {filters.status === STATUS_LABELS.pending && !filtersNarrowed ? (
                  <EmptyState
                    title="All caught up"
                    body="Nothing is waiting for review. Run discovery to look for new roles."
                    action={<RunDiscoveryButton />}
                  />
                ) : (
                  <EmptyState
                    title="No roles match"
                    body="Try a different search or clear the filters."
                    action={
                      <Button
                        className="rounded-full"
                        onClick={() => {
                          setFilters({ ...EMPTY_FILTERS, status: filters.status });
                          setPriorityOnly(false);
                        }}
                      >
                        Clear Filters
                      </Button>
                    }
                  />
                )}
              </div>
            ) : (
              <div className="mt-4">
                {visible.length > 0 && visible.every(isDeletable) && (
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed bg-card/60 px-4 py-2.5">
                    <p className="text-sm text-muted-foreground">
                      Clear these closed roles from your lists. They stay in the database.
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive active:bg-destructive/15"
                      onClick={() => setBulkDelete(true)}
                    >
                      <Trash2 className="size-4" />
                      Delete {visible.length === 1 ? "This Role" : `All ${visible.length}`}
                    </Button>
                  </div>
                )}
                {bulkDelete && (
                  <DeleteJobsDialog jobs={visible} open onOpenChange={setBulkDelete} />
                )}
                <ReviewList
                  jobs={visible}
                  onOpen={setOpenId}
                  showStatus={filters.status === "All"}
                />
                {filtersNarrowed && (
                  <p className="mt-3 text-xs text-muted-foreground" aria-live="polite">
                    Showing {visible.length} matching role{visible.length === 1 ? "" : "s"}.
                  </p>
                )}
              </div>
            )}
          </TabsContent>

          <TabsContent value="insights" className="mt-5">
            <InsightsTab onOpenJob={setOpenId} />
          </TabsContent>

          <TabsContent value="employers" className="mt-5">
            <PriorityEmployersPanel />
          </TabsContent>

          <TabsContent value="sources" className="mt-5">
            <SourcesPanel />
          </TabsContent>

          <TabsContent value="runs" className="mt-5">
            <RunsPanel />
          </TabsContent>

          <TabsContent value="people" className="mt-5">
            <PeoplePanel />
          </TabsContent>

          <TabsContent value="settings" className="mt-5">
            <SettingsPanel />
          </TabsContent>

          <TabsContent value="weekly" className="mt-5">
            <WeeklyDrafts onBack={() => setTab("review")} />
          </TabsContent>
        </Tabs>
      </main>
      <JobSheet
        job={open}
        admin
        onClose={() => setOpenId(null)}
        actions={open ? <ModerationActions job={open} size="default" /> : null}
        extras={open ? <AlsoListedOn job={open} /> : null}
      />
      <JobEditorDialog jobId={null} open={adding} onOpenChange={setAdding} />
    </div>
  );
}

/** Newly published roles (last 7 days), best 8–10, from the admin_weekly_digest function. */
function WeeklyDrafts({ onBack }: { onBack: () => void }) {
  const [limit, setLimit] = useState(10);
  const query = useQuery({
    queryKey: ["admin", "digest", limit],
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("admin_weekly_digest", { p_limit: limit });
      if (error) throw error;
      return (data ?? []) as FellowJob[];
    },
  });

  if (query.isLoading) return <p className="text-sm text-muted-foreground">Building drafts…</p>;
  if (query.isError)
    return <EmptyState title="Could not build drafts" body={errorMessage(query.error)} />;
  const jobs = query.data ?? [];
  if (jobs.length === 0)
    return (
      <div className="rounded-2xl border border-dashed bg-card p-12 text-center">
        <p className="font-display text-xl font-semibold">No roles published this week</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Approve opportunities to include them in this week's drafts.
        </p>
        <Button className="mt-5 rounded-full" onClick={onBack}>
          Review opportunities
        </Button>
      </div>
    );

  // Edits are remembered for this exact set of roles; a new week's roles start a fresh draft.
  const setKey = jobs.map((j) => j.id.slice(0, 8)).join("-");
  const drafts = [
    {
      title: "Weekly Email Draft",
      icon: Mail,
      text: emailDraft(jobs),
      tone: "bg-aqua",
      key: `frontier-draft-email-${setKey}`,
    },
    {
      title: "Weekly WhatsApp Update Draft",
      icon: MessageCircle,
      text: whatsappDraft(jobs),
      tone: "bg-spring",
      key: `frontier-draft-whatsapp-${setKey}`,
    },
  ];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sunshine/40 px-4 py-3 text-sm">
        <p>
          {jobs.length} role{jobs.length === 1 ? "" : "s"} from the last 7 days
        </p>
        <label className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Roles</span>
          <select
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
            className="h-8 rounded-full border bg-card px-2 text-sm"
            aria-label="Number of roles"
          >
            {[8, 9, 10].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {drafts.map((d) => (
          <DraftEditor
            key={d.key}
            title={d.title}
            icon={d.icon}
            tone={d.tone}
            generated={d.text}
            storageKey={d.key}
          />
        ))}
      </div>
    </>
  );
}
