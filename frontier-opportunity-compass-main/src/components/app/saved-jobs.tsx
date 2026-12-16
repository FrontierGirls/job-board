import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, BookmarkCheck, ExternalLink, X } from "lucide-react";
import { toast } from "sonner";

import { EmptyState } from "@/components/app/job-ui";
import { Button } from "@/components/ui/button";
import type { MySavedJobRow } from "@/lib/database.types";
import { errorMessage } from "@/lib/errors";
import { companyTone, formatDate, locationLabel, monogram } from "@/lib/jobs";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

// Saved roles: a Fellow bookmarks a role to come back to. Stored per user; only the Fellow can
// see their own list (20261216000800).

const KEY = ["fellow", "saved"] as const;

export function useMySavedJobs() {
  return useQuery({
    queryKey: KEY,
    queryFn: async (): Promise<MySavedJobRow[]> => {
      const { data, error } = await getSupabase().rpc("fellow_my_saved_jobs");
      if (error) throw error;
      return (data ?? []) as MySavedJobRow[];
    },
  });
}

export function useToggleSave() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ jobId, save }: { jobId: string; save: boolean }) => {
      const supabase = getSupabase();
      const { error } = save
        ? await supabase.rpc("fellow_save_job", { p_job_id: jobId })
        : await supabase.rpc("fellow_unsave_job", { p_job_id: jobId });
      if (error) throw error;
    },
    // Flip the bookmark straight away; roll back if the database says no.
    onMutate: async ({ jobId, save }) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const previous = queryClient.getQueryData<MySavedJobRow[]>(KEY);
      if (previous) {
        queryClient.setQueryData<MySavedJobRow[]>(
          KEY,
          save
            ? [
                {
                  job_id: jobId,
                  saved_at: new Date().toISOString(),
                  title: "",
                  company: null,
                  location: null,
                  region: "unknown",
                  apply_url: "",
                  deadline: null,
                  is_open: true,
                },
                ...previous,
              ]
            : previous.filter((s) => s.job_id !== jobId),
        );
      }
      return { previous };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(KEY, ctx.previous);
      toast.error(errorMessage(err));
    },
    onSuccess: (_d, v) => toast.success(v.save ? "Saved for later" : "Removed from Saved"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

/** Bookmark toggle. `variant="icon"` is the round button on cards; "full" shows a label. */
export function SaveButton({
  jobId,
  title,
  saved,
  variant = "icon",
  className,
}: {
  jobId: string;
  title: string;
  saved: boolean;
  variant?: "icon" | "full";
  className?: string;
}) {
  const toggle = useToggleSave();
  const Icon = saved ? BookmarkCheck : Bookmark;
  // Never disable the button while saving: a disabled button drops keyboard focus. Ignore repeat
  // presses instead.
  const onClick = () => {
    if (!toggle.isPending) toggle.mutate({ jobId, save: !saved });
  };
  if (variant === "full") {
    return (
      <Button
        type="button"
        variant="outline"
        onClick={onClick}
        aria-busy={toggle.isPending}
        aria-pressed={saved}
        className={cn(
          "rounded-full",
          saved && "border-ink bg-spring text-ink hover:bg-spring/85",
          className,
        )}
      >
        <Icon className="size-4" />
        {saved ? "Saved" : "Save"}
      </Button>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-busy={toggle.isPending}
      aria-pressed={saved}
      aria-label={`Save ${title}`}
      title={saved ? "Saved" : "Save for later"}
      className={cn(
        "relative z-10 grid size-10 shrink-0 place-items-center rounded-full border transition-[transform,background-color,border-color] duration-300 ease-[var(--ease-spring)] hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 active:scale-95",
        saved ? "border-ink bg-ink text-spring" : "border-border bg-card text-ink hover:border-ink",
        className,
      )}
    >
      <Icon className="size-[1.1rem]" />
    </button>
  );
}

/** Saved roles that have closed or left the board (open ones are shown as full cards). */
export function ClosedSavedList({ items }: { items: MySavedJobRow[] }) {
  const toggle = useToggleSave();
  if (items.length === 0) return null;
  return (
    <section className="mt-10">
      <h2 className="font-display text-lg font-semibold tracking-[-0.02em]">
        No longer on the board
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        These roles have closed or been taken down since you saved them.
      </p>
      <ul className="mt-4 grid gap-3">
        {items.map((s) => (
          <li
            key={s.job_id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card/70 p-4"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-xl font-display text-sm font-bold text-ink opacity-60",
                  companyTone(s.company),
                )}
              >
                {monogram(s.company)}
              </span>
              <div className="min-w-0">
                <p className="truncate font-semibold text-muted-foreground">{s.title}</p>
                <p className="text-sm text-muted-foreground">
                  {[s.company ?? "Employer not stated", s.location ?? locationLabel(s)].join(" · ")}
                  {" · "}Saved {formatDate(s.saved_at)}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              {s.apply_url && (
                <Button asChild size="sm" variant="ghost" className="rounded-full">
                  <a href={s.apply_url} target="_blank" rel="noopener noreferrer">
                    Advert
                    <ExternalLink className="size-3.5" />
                  </a>
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="rounded-full"
                disabled={toggle.isPending}
                onClick={() => toggle.mutate({ jobId: s.job_id, save: false })}
              >
                <X className="size-4" />
                Remove
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function NoSavedYet({ onBrowse }: { onBrowse: () => void }) {
  return (
    <EmptyState
      title="Nothing saved yet"
      body="Tap the bookmark on any role to keep it here while you decide."
      action={
        <Button className="rounded-full" onClick={onBrowse}>
          Browse roles
        </Button>
      }
    />
  );
}
