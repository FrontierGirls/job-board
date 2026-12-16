import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { AppHeader } from "@/components/app/app-header";
import {
  AppliedPrompt,
  MyApplicationsList,
  useMyApplications,
} from "@/components/app/applications";
import { EmptyState, FilterBar, JobCard, JobSheet } from "@/components/app/job-ui";
import { RequireAuth } from "@/components/app/require-auth";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/lib/auth";
import { errorMessage } from "@/lib/errors";
import {
  EMPTY_FILTERS,
  FELLOW_BOARD_COLUMNS,
  filterJobs,
  rankBySearch,
  filterOptions,
  sortJobs,
  type BoardJob,
  type FellowJob,
  type Filters,
} from "@/lib/jobs";
import { firstName } from "@/lib/names";
import { getSupabase } from "@/lib/supabase";

export const Route = createFileRoute("/jobs")({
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
  const { data, error } = await getSupabase()
    .from("fellow_jobs")
    .select(FELLOW_BOARD_COLUMNS)
    .order("relevance_rank")
    .limit(500);
  if (error) throw error;
  return (data ?? []) as FellowJob[];
}

function FellowBoard() {
  const { profile } = useAuth();
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [openId, setOpenId] = useState<string | null>(null);
  const [askApplied, setAskApplied] = useState<BoardJob | null>(null);
  const [tab, setTab] = useState("all");
  const query = useQuery({ queryKey: ["fellow", "jobs"], queryFn: fetchFellowJobs });
  const applications = useMyApplications();

  const jobs = useMemo(() => query.data ?? [], [query.data]);
  const visible = useMemo(
    () => rankBySearch(sortJobs(filterJobs(jobs, filters), filters.sort), filters.q),
    [jobs, filters],
  );
  const options = useMemo(() => filterOptions(jobs), [jobs]);
  const appliedAt = useMemo(
    () => new Map((applications.data ?? []).map((a) => [a.job_id, a.applied_at])),
    [applications.data],
  );
  const open = jobs.find((j) => j.id === openId) ?? null;
  const name = firstName(profile?.full_name);

  // Clicking Apply opens the employer's page in a new tab; we ask on return whether they
  // applied, unless the role is already in their list.
  const onApply = (job: BoardJob) => () => {
    if (!appliedAt.has(job.id)) setAskApplied(job);
  };

  return (
    <div className="min-h-screen">
      <AppHeader current="fellow" />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold sm:text-3xl">
            {name ? `Welcome back, ${name}` : "Welcome back"}
          </h1>
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="rounded-full">
            <TabsTrigger value="all" className="rounded-full">
              All Opportunities
            </TabsTrigger>
            <TabsTrigger value="applied" className="rounded-full">
              My Applications{applications.data ? ` (${applications.data.length})` : ""}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="all" className="mt-5">
            <FilterBar
              filters={filters}
              setFilters={setFilters}
              options={options}
              showStatus={false}
              familyLabel="Category"
              showWorkplace={false}
              showSort
            />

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
              <p className="mt-5 text-sm text-muted-foreground">Loading opportunities…</p>
            ) : jobs.length === 0 ? (
              <EmptyState
                title="No opportunities yet"
                body="New roles appear here as soon as the Frontier team has checked and approved them."
              />
            ) : (
              <>
                <p className="mt-5 text-sm text-muted-foreground" aria-live="polite">
                  Showing {visible.length} of {jobs.length} opportunities
                </p>
                {visible.length === 0 ? (
                  <EmptyState
                    title="No opportunities match"
                    body="Try a different keyword or clear your filters."
                    action={
                      <Button className="rounded-full" onClick={() => setFilters(EMPTY_FILTERS)}>
                        Reset Filters
                      </Button>
                    }
                  />
                ) : (
                  <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {visible.map((j) => (
                      <JobCard
                        key={j.id}
                        job={j}
                        admin={false}
                        onOpen={() => setOpenId(j.id)}
                        appliedAt={appliedAt.get(j.id)}
                        onApply={onApply(j)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </TabsContent>

          <TabsContent value="applied" className="mt-5">
            {applications.isError ? (
              <EmptyState
                title="Could not load your applications"
                body={errorMessage(applications.error)}
              />
            ) : applications.isLoading ? (
              <p className="text-sm text-muted-foreground">Loading your applications…</p>
            ) : (
              <MyApplicationsList items={applications.data ?? []} />
            )}
          </TabsContent>
        </Tabs>
      </main>
      <JobSheet
        job={open}
        admin={false}
        onClose={() => setOpenId(null)}
        appliedAt={open ? appliedAt.get(open.id) : undefined}
        onApply={
          open
            ? () => {
                setOpenId(null);
                onApply(open)();
              }
            : undefined
        }
      />
      <AppliedPrompt job={askApplied} onClose={() => setAskApplied(null)} />
    </div>
  );
}
