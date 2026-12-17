import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { LayoutGrid, MapPin, RotateCcw, Search, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { AppHeader, type FellowTab } from "@/components/app/app-header";
import {
  MarkAppliedButton,
  MyApplicationsList,
  useApplyReminder,
  useMyApplications,
  useSetApplied,
} from "@/components/app/applications";
import {
  FeedbackPanel,
  ReportButton,
  StageSelect,
  hasPreferences,
  matchesPreferences,
  useMyPreferences,
} from "@/components/app/engagement";
import { EmptyState, JobCard, JobSheet } from "@/components/app/job-ui";
import { RequireAuth } from "@/components/app/require-auth";
import {
  ClosedSavedList,
  NoSavedYet,
  SaveButton,
  useMySavedJobs,
} from "@/components/app/saved-jobs";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth";
import { errorMessage } from "@/lib/errors";
import {
  EMPTY_FILTERS,
  FELLOW_BOARD_COLUMNS,
  FELLOW_SORT_OPTIONS,
  filterJobs,
  filterOptions,
  rankBySearch,
  sortJobs,
  type BoardJob,
  type FellowJob,
  type Filters,
} from "@/lib/jobs";
import { firstName } from "@/lib/names";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

type JobsSearch = { tab?: "saved" | "applied" };

const PAGE_SIZE = 12;

export const Route = createFileRoute("/jobs")({
  validateSearch: (s: Record<string, unknown>): JobsSearch =>
    s["tab"] === "saved" || s["tab"] === "applied" ? { tab: s["tab"] } : {},
  head: () => ({ meta: [{ title: "Opportunities — Frontier Jobs" }] }),
  component: () => (
    <RequireAuth>
      <FellowBoard />
    </RequireAuth>
  ),
});

/**
 * Fellows read only `fellow_jobs`: published, not past their deadline, public columns only.
 * The view returns no rows to signed-out or disabled users.
 */
async function fetchFellowJobs(): Promise<FellowJob[]> {
  // Read in pages so the board keeps working however many roles are live.
  const PAGE = 500;
  const rows: FellowJob[] = [];
  for (let from = 0; from < 10_000; from += PAGE) {
    const { data, error } = await getSupabase()
      .from("fellow_jobs")
      .select(FELLOW_BOARD_COLUMNS)
      .order("relevance_rank")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as FellowJob[]));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

function CompactSelect({
  label,
  value,
  options,
  onChange,
  allLabel,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (v: string) => void;
  /** Text for the "All" choice; leave out when there is no "All" (Sort by). */
  allLabel?: string;
}) {
  const active = allLabel !== undefined && value !== "All";
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        aria-label={label}
        className={cn(
          "h-10 w-auto min-w-0 gap-1.5 rounded-full border-border/80 bg-card px-4 text-sm",
          active && "border-ink bg-aqua/60",
        )}
      >
        <span className="text-muted-foreground">{label}:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {allLabel !== undefined && <SelectItem value="All">{allLabel}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function CardGridSkeleton() {
  return (
    <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3" aria-hidden>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="rounded-[1.5rem] border bg-card p-6">
          <div className="flex gap-3">
            <Skeleton className="size-12 rounded-2xl" />
            <div className="flex-1 space-y-2 pt-1">
              <Skeleton className="h-3.5 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
          <Skeleton className="mt-5 h-6 w-4/5" />
          <div className="mt-4 flex gap-2">
            <Skeleton className="h-6 w-24 rounded-full" />
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
          <Skeleton className="mt-6 h-10 w-full rounded-full" />
        </div>
      ))}
    </div>
  );
}

function TabLink({
  tab,
  active,
  count,
  children,
}: {
  tab: FellowTab;
  active: boolean;
  count?: number | undefined;
  children: ReactNode;
}) {
  return (
    <Link
      to="/jobs"
      search={tab === "roles" ? {} : { tab }}
      replace
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative inline-flex h-12 shrink-0 items-center gap-2 rounded-md px-1 text-sm font-semibold transition-transform duration-300 ease-[var(--ease-spring)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink active:scale-95",
        active ? "text-ink" : "text-muted-foreground hover:text-ink",
      )}
    >
      {children}
      {count !== undefined && (
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-xs",
            active ? "bg-ink text-white" : "bg-muted text-ink/70",
          )}
        >
          <span className="sr-only">(</span>
          {count}
          <span className="sr-only">)</span>
        </span>
      )}
      <span
        aria-hidden
        className={cn(
          "absolute inset-x-0 -bottom-px h-[3px] origin-center rounded-full bg-ink transition-transform duration-300 ease-[var(--ease-spring)]",
          active ? "scale-x-100" : "scale-x-0",
        )}
      />
    </Link>
  );
}

/** Location / Category field inside the hero search bar. */
function SearchSelect({
  icon: Icon,
  label,
  allLabel,
  value,
  options,
  onChange,
}: {
  icon: typeof MapPin;
  label: string;
  allLabel: string;
  value: string;
  options: readonly string[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="relative flex h-12 min-w-0 items-center rounded-xl pl-4 focus-within:bg-muted lg:w-56 lg:rounded-full lg:before:absolute lg:before:-left-0.5 lg:before:h-6 lg:before:w-px lg:before:bg-border">
      <Icon className="size-[1.125rem] shrink-0 text-muted-foreground" aria-hidden />
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          aria-label={label}
          className="h-12 min-w-0 flex-1 border-0 bg-transparent pl-2.5 pr-3 text-[0.95rem] shadow-none focus:ring-0 focus-visible:ring-2 focus-visible:ring-ink"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="All">{allLabel}</SelectItem>
          {options.map((o) => (
            <SelectItem key={o} value={o}>
              {o}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function FellowBoard() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const tab: FellowTab = search.tab ?? "roles";
  const setTab = (t: FellowTab) =>
    navigate({ to: "/jobs", search: t === "roles" ? {} : { tab: t }, replace: true });

  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [openId, setOpenId] = useState<string | null>(null);
  const [onlyPreferred, setOnlyPreferred] = useState(false);
  // Progressive loading: the board shows a page of roles at a time as the list grows.
  const [shown, setShown] = useState(PAGE_SIZE);
  const query = useQuery({ queryKey: ["fellow", "jobs"], queryFn: fetchFellowJobs });
  const applications = useMyApplications();
  const saved = useMySavedJobs();
  const preferences = useMyPreferences();
  const prefs = hasPreferences(preferences.data) ? preferences.data : null;

  const jobs = useMemo(() => query.data ?? [], [query.data]);
  const visible = useMemo(() => {
    let list = sortJobs(filterJobs(jobs, filters), filters.sort);
    if (prefs) {
      if (onlyPreferred) list = list.filter((j) => matchesPreferences(j, prefs));
      // "Most relevant" shows the roles that match the Fellow's preferences first.
      else if (filters.sort === "Most relevant")
        list = [
          ...list.filter((j) => matchesPreferences(j, prefs)),
          ...list.filter((j) => !matchesPreferences(j, prefs)),
        ];
    }
    return rankBySearch(list, filters.q);
  }, [jobs, filters, prefs, onlyPreferred]);
  useEffect(() => setShown(PAGE_SIZE), [filters, onlyPreferred]);
  const preferredCount = useMemo(
    () => (prefs ? jobs.filter((j) => matchesPreferences(j, prefs)).length : 0),
    [jobs, prefs],
  );
  const options = useMemo(() => filterOptions(jobs), [jobs]);
  const appliedAt = useMemo(
    () => new Map((applications.data ?? []).map((a) => [a.job_id, a.applied_at])),
    [applications.data],
  );
  const stageOfJob = useMemo(
    () => new Map((applications.data ?? []).map((a) => [a.job_id, a.application_status])),
    [applications.data],
  );
  const savedIds = useMemo(() => new Set((saved.data ?? []).map((s) => s.job_id)), [saved.data]);
  const savedOpen = useMemo(() => jobs.filter((j) => savedIds.has(j.id)), [jobs, savedIds]);
  const savedClosed = useMemo(() => {
    const onBoard = new Set(jobs.map((j) => j.id));
    return (saved.data ?? []).filter((s) => s.title && !onBoard.has(s.job_id));
  }, [saved.data, jobs]);

  const open = jobs.find((j) => j.id === openId) ?? null;
  const name = firstName(profile?.full_name);
  const set = (k: keyof Filters) => (v: string) => setFilters((f) => ({ ...f, [k]: v }));
  const filtered =
    filters.q !== "" ||
    filters.family !== "All" ||
    filters.location !== "All" ||
    filters.type !== "All" ||
    onlyPreferred;

  // Apply only opens the employer's page. Recording an application is a separate, explicit step
  // (the "I've applied" button, or the reminder's action), never assumed from the click.
  const remind = useApplyReminder();
  const setApplied = useSetApplied();
  const onApply = (job: BoardJob) => () => {
    if (!appliedAt.has(job.id)) remind(job);
  };

  const card = (j: BoardJob) => (
    <JobCard
      key={j.id}
      job={j}
      admin={false}
      onOpen={() => setOpenId(j.id)}
      appliedAt={appliedAt.get(j.id)}
      onApply={onApply(j)}
      corner={<SaveButton jobId={j.id} title={j.title} saved={savedIds.has(j.id)} />}
    />
  );

  return (
    <div className="min-h-screen">
      <AppHeader current="fellow" tab={tab} />

      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        {/* Hero: greeting and search */}
        <section className="relative isolate overflow-hidden bg-ink text-white">
          <div aria-hidden className="bg-signin-hero absolute inset-0 -z-10 opacity-80" />
          <div
            aria-hidden
            className="grain absolute inset-0 -z-10 opacity-[0.14] mix-blend-overlay"
          />
          <div className="mx-auto max-w-7xl px-4 pb-7 pt-8 sm:px-6 sm:pb-9 sm:pt-11">
            <p className="text-sm text-white/70">
              {name ? `Hi ${name}, welcome back.` : "Welcome back."}
            </p>
            <h1 className="mt-1.5 font-display text-[2rem] font-medium leading-[1.08] tracking-[-0.03em] sm:text-[2.75rem]">
              Your next opportunity starts <span className="text-spring">here.</span>
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-[1.7] text-white/70 sm:text-base">
              Discover curated opportunities in AI, technology and digital transformation, reviewed
              by the Frontier team.
            </p>

            <form
              role="search"
              aria-label="Search roles"
              onSubmit={(e) => {
                e.preventDefault();
                setTab("roles");
                document.getElementById("results")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="mt-6 flex flex-col gap-1 rounded-2xl bg-white p-1.5 text-ink shadow-float sm:mt-7 lg:flex-row lg:items-center lg:rounded-full"
            >
              <label className="flex h-12 flex-1 items-center gap-3 rounded-xl px-4 focus-within:bg-muted lg:rounded-full">
                <Search className="size-[1.125rem] shrink-0 text-muted-foreground" aria-hidden />
                <span className="sr-only">Keyword</span>
                <input
                  value={filters.q}
                  onChange={(e) => set("q")(e.target.value)}
                  placeholder="Job title, skill or company"
                  className="h-12 w-full self-stretch bg-transparent text-[0.95rem] outline-none placeholder:text-muted-foreground"
                />
                {filters.q && (
                  <button
                    type="button"
                    onClick={() => set("q")("")}
                    aria-label="Clear keyword"
                    className="grid size-8 place-items-center rounded-full hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink active:scale-90"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                )}
              </label>
              <div className="grid grid-cols-2 gap-1 border-t border-border/70 pt-1 lg:contents">
                <SearchSelect
                  icon={MapPin}
                  label="Location"
                  allLabel="Anywhere"
                  value={filters.location}
                  options={options.location}
                  onChange={set("location")}
                />
                <SearchSelect
                  icon={LayoutGrid}
                  label="Category"
                  allLabel="All categories"
                  value={filters.family}
                  options={options.family}
                  onChange={set("family")}
                />
              </div>
              <Button
                type="submit"
                className="mt-1 h-12 rounded-xl bg-ink px-7 text-[0.95rem] text-white transition-transform duration-300 ease-[var(--ease-spring)] hover:-translate-y-0.5 hover:bg-ink active:scale-[0.97] lg:mt-0 lg:rounded-full"
              >
                Search
              </Button>
            </form>
          </div>
        </section>

        {/* Tabs */}
        <nav
          aria-label="Your roles"
          className="sticky top-16 z-20 border-b border-border/70 bg-background/90 backdrop-blur-xl"
        >
          <div className="mx-auto flex max-w-7xl gap-6 overflow-x-auto px-4 sm:px-6">
            <TabLink tab="roles" active={tab === "roles"} count={jobs.length}>
              All roles
            </TabLink>
            <TabLink tab="saved" active={tab === "saved"} count={savedIds.size}>
              Saved
            </TabLink>
            <TabLink tab="applied" active={tab === "applied"} count={applications.data?.length}>
              My applications
            </TabLink>
          </div>
        </nav>

        <div id="results" className="mx-auto max-w-7xl scroll-mt-32 px-4 pb-20 pt-6 sm:px-6">
          {tab === "roles" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground" aria-live="polite">
                  {/* The tab already shows the total; only say how many match a filter. */}
                  {query.isSuccess && filtered && (
                    <>
                      <span className="font-semibold text-ink">{visible.length}</span> of{" "}
                      {jobs.length} roles
                    </>
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {prefs && (
                    <button
                      type="button"
                      aria-pressed={onlyPreferred}
                      onClick={() => setOnlyPreferred((v) => !v)}
                      className={cn(
                        "inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-transform duration-300 ease-[var(--ease-spring)] hover:-translate-y-0.5 hover:border-ink/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 active:scale-[0.97]",
                        onlyPreferred ? "border-ink bg-ink text-white" : "border-border bg-card",
                      )}
                    >
                      <Sparkles className="size-4" aria-hidden />
                      My preferences
                      <span className="text-xs opacity-70">({preferredCount})</span>
                    </button>
                  )}
                  {filtered && (
                    <Button
                      variant="ghost"
                      className="h-10 rounded-full"
                      onClick={() => {
                        setOnlyPreferred(false);
                        setFilters((f) => ({ ...EMPTY_FILTERS, sort: f.sort }));
                      }}
                    >
                      <RotateCcw className="size-4" aria-hidden />
                      Clear filters
                    </Button>
                  )}
                  <CompactSelect
                    label="Type"
                    value={filters.type}
                    options={options.type}
                    onChange={set("type")}
                    allLabel="All"
                  />
                  <CompactSelect
                    label="Sort by"
                    value={filters.sort}
                    options={FELLOW_SORT_OPTIONS}
                    onChange={set("sort")}
                  />
                </div>
              </div>

              {query.isError ? (
                <EmptyState
                  title="Could not load opportunities"
                  body={errorMessage(query.error)}
                  action={
                    <Button className="rounded-full" onClick={() => query.refetch()}>
                      Try again
                    </Button>
                  }
                />
              ) : query.isLoading ? (
                <CardGridSkeleton />
              ) : jobs.length === 0 ? (
                <EmptyState
                  title="No opportunities yet"
                  body="New roles appear here as soon as the Frontier team has checked and approved them."
                />
              ) : visible.length === 0 ? (
                <EmptyState
                  title="No roles match"
                  body="Try a different keyword or clear your filters."
                  action={
                    <Button
                      className="rounded-full"
                      onClick={() => {
                        setOnlyPreferred(false);
                        setFilters(EMPTY_FILTERS);
                      }}
                    >
                      Clear filters
                    </Button>
                  }
                />
              ) : (
                <>
                  <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                    {visible.slice(0, shown).map(card)}
                  </div>
                  {visible.length > shown && (
                    <div className="mt-8 flex flex-col items-center gap-2">
                      <p className="text-sm text-muted-foreground">
                        Showing {shown} of {visible.length} roles
                      </p>
                      <Button
                        variant="outline"
                        className="h-11 rounded-full px-6 transition-transform duration-300 ease-[var(--ease-spring)] hover:-translate-y-0.5 active:scale-[0.97]"
                        onClick={() => setShown((n) => n + PAGE_SIZE)}
                      >
                        Show {Math.min(PAGE_SIZE, visible.length - shown)} more roles
                      </Button>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {tab === "saved" && (
            <>
              {saved.isError ? (
                <EmptyState
                  title="Could not load your saved roles"
                  body={errorMessage(saved.error)}
                />
              ) : saved.isLoading || query.isLoading ? (
                <CardGridSkeleton />
              ) : savedOpen.length === 0 && savedClosed.length === 0 ? (
                <NoSavedYet onBrowse={() => setTab("roles")} />
              ) : (
                <>
                  {savedOpen.length > 0 && (
                    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                      {savedOpen.map(card)}
                    </div>
                  )}
                  <ClosedSavedList items={savedClosed} />
                </>
              )}
            </>
          )}

          {tab === "applied" &&
            (applications.isError ? (
              <EmptyState
                title="Could not load your applications"
                body={errorMessage(applications.error)}
              />
            ) : applications.isLoading ? (
              <p className="text-sm text-muted-foreground">Loading your applications…</p>
            ) : (
              <MyApplicationsList items={applications.data ?? []} />
            ))}
        </div>
      </main>

      <JobSheet
        job={open}
        admin={false}
        onClose={() => setOpenId(null)}
        appliedAt={open ? appliedAt.get(open.id) : undefined}
        extras={
          open ? (
            <>
              {stageOfJob.get(open.id) && (
                <section
                  aria-label="Your application"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/60 p-4"
                >
                  <p className="text-sm font-semibold">Your application</p>
                  <div className="flex flex-wrap items-center gap-1">
                    <StageSelect
                      jobId={open.id}
                      title={open.title}
                      value={stageOfJob.get(open.id) ?? "applied"}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      className="rounded-full"
                      disabled={setApplied.isPending}
                      onClick={() => setApplied.mutate({ jobId: open.id, applied: false })}
                    >
                      Remove
                      <span className="sr-only"> {open.title} from My applications</span>
                    </Button>
                  </div>
                </section>
              )}
              <FeedbackPanel job={open} />
              <ReportButton job={open} />
            </>
          ) : undefined
        }
        actions={
          open ? (
            <>
              {!appliedAt.has(open.id) && <MarkAppliedButton job={open} />}
              <SaveButton
                jobId={open.id}
                title={open.title}
                saved={savedIds.has(open.id)}
                variant="full"
              />
            </>
          ) : undefined
        }
        onApply={open ? onApply(open) : undefined}
      />
    </div>
  );
}
