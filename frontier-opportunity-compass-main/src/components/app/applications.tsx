import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, Undo2 } from "lucide-react";
import { toast } from "sonner";

import { StageSelect } from "@/components/app/engagement";
import { EmptyState, Pill } from "@/components/app/job-ui";
import { Button } from "@/components/ui/button";
import type { MyApplicationRow } from "@/lib/database.types";
import { errorMessage } from "@/lib/errors";
import { formatDate, locationLabel, type BoardJob } from "@/lib/jobs";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

// Application tracking: a Fellow records that they applied (on the employer's site), then moves it
// through Interviewing, Offer or Unsuccessful. Stored per user; only the Fellow can see their list.

const KEY = ["fellow", "applications"] as const;

export function useMyApplications() {
  return useQuery({
    queryKey: KEY,
    queryFn: async (): Promise<MyApplicationRow[]> => {
      const { data, error } = await getSupabase().rpc("fellow_my_applications");
      if (error) throw error;
      return (data ?? []) as MyApplicationRow[];
    },
  });
}

export function useSetApplied() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ jobId, applied }: { jobId: string; applied: boolean }) => {
      const supabase = getSupabase();
      const { error } = applied
        ? await supabase.rpc("fellow_mark_applied", { p_job_id: jobId })
        : await supabase.rpc("fellow_unmark_applied", { p_job_id: jobId });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      toast.success(v.applied ? "Added to My applications" : "Removed from My applications");
      queryClient.invalidateQueries({ queryKey: KEY });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

/**
 * Marking a role as applied is separate from the Apply link: opening the employer's page is not an
 * application. The Fellow confirms it here once they have actually submitted one.
 */
export function MarkAppliedButton({
  job,
  appliedAt,
  className,
}: {
  job: Pick<BoardJob, "id" | "title">;
  appliedAt?: string | undefined;
  className?: string;
}) {
  const setApplied = useSetApplied();
  const applied = !!appliedAt;
  return (
    <Button
      variant="outline"
      aria-pressed={applied}
      disabled={setApplied.isPending}
      onClick={() => setApplied.mutate({ jobId: job.id, applied: !applied })}
      className={cn(
        "rounded-full transition-transform duration-300 ease-[var(--ease-spring)] hover:-translate-y-0.5 active:scale-[0.97]",
        applied && "border-spring bg-spring/40 hover:bg-spring/60",
        className,
      )}
    >
      <CheckCircle2 className="size-4" aria-hidden />
      {applied ? "Applied" : "I've applied"}
      <span className="sr-only">
        {applied
          ? ` to ${job.title}. Press to remove it from My applications.`
          : ` to ${job.title}`}
      </span>
    </Button>
  );
}

/** After Apply opens the employer's page: a reminder that offers to record it, without asking. */
export function useApplyReminder() {
  const setApplied = useSetApplied();
  return (job: Pick<BoardJob, "id" | "title">) =>
    toast("The employer's page opened in a new tab", {
      description: "When you have submitted your application, record it here to track it.",
      duration: 12_000,
      action: {
        label: "I've applied",
        onClick: () => setApplied.mutate({ jobId: job.id, applied: true }),
      },
    });
}

export function MyApplicationsList({
  items,
  emptyTitle = "No applications tracked yet",
  emptyBody = "When you apply for a role, press I've applied and it will appear here.",
}: {
  items: MyApplicationRow[];
  emptyTitle?: string;
  emptyBody?: string;
}) {
  const setApplied = useSetApplied();
  if (items.length === 0) {
    return <EmptyState title={emptyTitle} body={emptyBody} />;
  }
  const counts = new Map<string, number>();
  for (const a of items)
    counts.set(a.application_status, (counts.get(a.application_status) ?? 0) + 1);
  return (
    <>
      {/* The tab already shows how many applications there are; only add the stages. */}
      {(counts.get("interviewing") || counts.get("offer")) && (
        <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">
          {(["interviewing", "offer"] as const)
            .filter((s) => counts.get(s))
            .map((s) => `${counts.get(s)} ${s === "offer" ? "with an offer" : "interviewing"}`)
            .join(" · ")}
        </p>
      )}
      <ul className="mt-4 grid gap-3">
        {items.map((a) => (
          <li
            key={a.job_id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-card"
          >
            <div className="min-w-0">
              <p className="font-semibold leading-snug">{a.title}</p>
              <p className="text-sm text-muted-foreground">
                {[a.company ?? "Employer not stated", locationLabel(a)].join(" · ")}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Pill className="border border-border bg-card text-muted-foreground">
                  <CheckCircle2 className="size-3" />
                  Applied {formatDate(a.applied_at)}
                </Pill>
                {a.is_open ? (
                  <Pill className="bg-secondary text-foreground">
                    {a.deadline ? `Closes ${formatDate(a.deadline)}` : "Still open"}
                  </Pill>
                ) : (
                  <Pill className="bg-muted text-muted-foreground">No longer on the board</Pill>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StageSelect jobId={a.job_id} value={a.application_status} title={a.title} />
              <Button asChild size="sm" variant="outline" className="rounded-full">
                <a href={a.apply_url} target="_blank" rel="noopener noreferrer">
                  View advert
                  <ExternalLink className="size-3.5" />
                </a>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="rounded-full"
                disabled={setApplied.isPending}
                onClick={() => setApplied.mutate({ jobId: a.job_id, applied: false })}
              >
                <Undo2 className="size-4" />
                Remove
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
