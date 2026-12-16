import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, Undo2 } from "lucide-react";
import { toast } from "sonner";

import { EmptyState, Pill } from "@/components/app/job-ui";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { MyApplicationRow } from "@/lib/database.types";
import { errorMessage } from "@/lib/errors";
import { formatDate, locationLabel, type BoardJob } from "@/lib/jobs";
import { getSupabase } from "@/lib/supabase";

// Application tracking: a Fellow records that they applied (on the employer's site).
// Stored per user in the database; only the Fellow can see their own list.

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

function useSetApplied() {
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

/** Asked after the Fellow clicks Apply (the employer's page opens in a new tab). */
export function AppliedPrompt({ job, onClose }: { job: BoardJob | null; onClose: () => void }) {
  const setApplied = useSetApplied();
  return (
    <Dialog open={!!job} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {job && (
          <>
            <DialogHeader>
              <DialogTitle className="font-display">Did you apply?</DialogTitle>
              <DialogDescription>
                {job.title} · {job.company ?? "Employer not stated"}. The employer's page opened in
                a new tab. If you submitted an application, we'll add it to My applications so you
                can keep track.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2">
              <Button variant="ghost" className="rounded-full" onClick={onClose}>
                Not yet
              </Button>
              <Button
                className="rounded-full bg-spring text-ink hover:bg-spring/85"
                disabled={setApplied.isPending}
                onClick={() =>
                  setApplied.mutate({ jobId: job.id, applied: true }, { onSuccess: onClose })
                }
              >
                <CheckCircle2 className="size-4" />
                {setApplied.isPending ? "Saving…" : "Yes, I applied"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function MyApplicationsList({ items }: { items: MyApplicationRow[] }) {
  const setApplied = useSetApplied();
  if (items.length === 0) {
    return (
      <EmptyState
        title="No applications tracked yet"
        body="When you apply for a role, tell us and it will appear here."
      />
    );
  }
  return (
    <ul className="mt-4 grid gap-3">
      {items.map((a) => (
        <li
          key={a.job_id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-card"
        >
          <div className="min-w-0">
            <p className="font-semibold leading-snug">{a.title}</p>
            <p className="text-sm text-muted-foreground">
              {[a.company ?? "Employer not stated", a.location ?? locationLabel(a)].join(" · ")}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Pill className="bg-spring text-ink">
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
          <div className="flex flex-wrap gap-2">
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
  );
}
