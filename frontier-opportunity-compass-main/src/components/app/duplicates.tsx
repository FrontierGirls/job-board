import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ExternalLink, Layers, X } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { Pill, statusStyle } from "@/components/app/job-ui";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { JobStatus } from "@/lib/database.types";
import { errorMessage } from "@/lib/errors";
import {
  OPPORTUNITY_LABELS,
  REGION_LABELS,
  STATUS_LABELS,
  WORKPLACE_LABELS,
  formatDate,
  label,
  locationLabel,
  type BoardJob,
} from "@/lib/jobs";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

// Duplicate review (20261217000100). Certain duplicates (same application link, same employer job
// ID, or same employer and reference number) never reach the queue: they are linked to the existing
// role. Uncertain ones are flagged, and the admin sees both roles side by side before approving.

type Card = {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  region: string;
  workplace_type: string;
  opportunity_type: string;
  salary: string | null;
  apply_url: string;
  external_refs: string[] | null;
  posted_at: string | null;
  first_seen_at: string;
  deadline: string | null;
  status: JobStatus;
  source: string | null;
  description: string | null;
};
type Details = {
  match: {
    certainty?: "certain" | "possible";
    score?: number;
    title_similarity?: number;
    description_similarity?: number;
    reasons?: string[];
    dismissed_at?: string;
  } | null;
  job: Card;
  existing: Card | null;
  linked: {
    id: string;
    source: string;
    apply_url: string;
    first_seen_at: string;
    reasons: string[] | null;
  }[];
};

export const MATCH_REASON_LABELS: Record<string, string> = {
  same_employer: "Same employer (including known aliases)",
  same_application_link: "Same application link",
  same_employer_job_id: "Same job ID on the employer's system",
  same_reference_number: "Same reference number in the advert",
  same_title: "Same job title",
  similar_title: "Similar job title",
  similar_description: "Similar description",
  same_location: "Same location",
  location_unclear: "Location unclear on one of them",
  different_location: "Different location",
};

export const isPossibleDuplicate = (j: BoardJob) =>
  j.status === "pending" &&
  !!j.possible_duplicate_of &&
  (j.review_flags ?? []).includes("possible_duplicate");

function useDuplicateDetails(jobId: string | null) {
  return useQuery({
    queryKey: ["admin", "duplicate", jobId],
    enabled: !!jobId,
    queryFn: async (): Promise<Details> => {
      const { data, error } = await getSupabase().rpc("admin_duplicate_details", {
        p_job_id: jobId as string,
      });
      if (error) throw error;
      return data as unknown as Details;
    },
  });
}

function Row({ name, a, b }: { name: string; a: ReactNode; b: ReactNode }) {
  const same = typeof a === "string" && a === b;
  return (
    <div className="grid grid-cols-[7rem_1fr_1fr] gap-3 border-t border-border/60 py-2 text-sm sm:grid-cols-[9rem_1fr_1fr]">
      <dt className="text-muted-foreground">{name}</dt>
      <dd className={cn("min-w-0 break-words", same && "font-medium")}>{a || "—"}</dd>
      <dd className={cn("min-w-0 break-words", same && "font-medium")}>{b || "—"}</dd>
    </div>
  );
}

function Header({ card, tag }: { card: Card; tag: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-muted/60 p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tag}</p>
      <p className="mt-1 font-display text-base font-medium leading-snug">{card.title}</p>
      <p className="text-sm text-muted-foreground">{card.company ?? "Employer not stated"}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Pill className={statusStyle[card.status]}>{STATUS_LABELS[card.status]}</Pill>
        <a
          href={card.apply_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded text-xs font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        >
          Open advert
          <span className="sr-only"> for {card.title} (new tab)</span>
          <ExternalLink className="size-3" aria-hidden />
        </a>
      </div>
    </div>
  );
}

/**
 * The flagged role and the existing one, side by side, with why they were matched. Approve anyway
 * publishes the new role; Reject as duplicate links it to the existing role; Not a duplicate clears
 * the flag (and the pair is not flagged again).
 */
export function DuplicateCompareDialog({
  job,
  open,
  onOpenChange,
  onApprove,
  approving,
}: {
  job: BoardJob;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onApprove?: (() => void) | undefined;
  approving?: boolean;
}) {
  const queryClient = useQueryClient();
  const details = useDuplicateDetails(open ? job.id : null);
  const resolve = useMutation({
    mutationFn: async (isDuplicate: boolean) => {
      const { error } = await getSupabase().rpc("admin_resolve_duplicate", {
        p_job_id: job.id,
        p_is_duplicate: isDuplicate,
        p_note: null,
      });
      if (error) throw error;
      return isDuplicate;
    },
    onSuccess: (isDuplicate) => {
      toast.success(
        isDuplicate
          ? "Rejected as a duplicate and linked to the existing role"
          : "Marked as not a duplicate. It stays in the review queue.",
      );
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      onOpenChange(false);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const d = details.data;
  const m = d?.match;
  const pct = (v: number | undefined) => (v == null ? "—" : `${Math.round(v * 100)}%`);
  const place = (c: Card) =>
    [locationLabel({ region: c.region as BoardJob["region"], location: c.location }), c.location]
      .filter(Boolean)
      .join(" · advertised as ");
  const busy = resolve.isPending || !!approving;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display">
            <Copy className="size-5" aria-hidden />
            Possible duplicate
          </DialogTitle>
          <DialogDescription>
            This role looks like one already on the board or in the queue. Compare them before you
            decide.
          </DialogDescription>
        </DialogHeader>

        {details.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading both roles…</p>
        ) : details.isError ? (
          <p className="text-sm text-destructive">{errorMessage(details.error)}</p>
        ) : d && d.existing ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-sunshine bg-sunshine/30 p-3 text-sm">
              <p className="font-medium">
                Why they were matched
                {m?.score != null && (
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    · title {pct(m.title_similarity)} alike, description{" "}
                    {pct(m.description_similarity)} alike
                  </span>
                )}
              </p>
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {(m?.reasons ?? []).map((r) => (
                  <li key={r}>
                    <Pill
                      className={
                        r === "different_location"
                          ? "bg-card text-muted-foreground"
                          : "bg-card text-ink"
                      }
                    >
                      {MATCH_REASON_LABELS[r] ?? r}
                    </Pill>
                  </li>
                ))}
              </ul>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Header card={d.job} tag="New role" />
              <Header card={d.existing} tag="Existing role" />
            </div>

            <dl>
              <Row name="Source" a={d.job.source} b={d.existing.source} />
              <Row name="Location" a={place(d.job)} b={place(d.existing)} />
              <Row
                name="Workplace"
                a={label(WORKPLACE_LABELS, d.job.workplace_type)}
                b={label(WORKPLACE_LABELS, d.existing.workplace_type)}
              />
              <Row
                name="Type"
                a={label(OPPORTUNITY_LABELS, d.job.opportunity_type)}
                b={label(OPPORTUNITY_LABELS, d.existing.opportunity_type)}
              />
              <Row name="Pay" a={d.job.salary} b={d.existing.salary} />
              <Row
                name="Posted"
                a={d.job.posted_at ? formatDate(d.job.posted_at) : "Not stated"}
                b={d.existing.posted_at ? formatDate(d.existing.posted_at) : "Not stated"}
              />
              <Row
                name="Closing date"
                a={d.job.deadline ? formatDate(d.job.deadline) : "Not stated"}
                b={d.existing.deadline ? formatDate(d.existing.deadline) : "Not stated"}
              />
              <Row
                name="Job IDs"
                a={(d.job.external_refs ?? []).join(", ")}
                b={(d.existing.external_refs ?? []).join(", ")}
              />
              <Row
                name="Description"
                a={<Excerpt text={d.job.description} />}
                b={<Excerpt text={d.existing.description} />}
              />
            </dl>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            The matching role is no longer available, so there is nothing to compare.
          </p>
        )}

        <DialogFooter className="sticky -bottom-6 -mx-6 -mb-6 flex-wrap gap-2 border-t bg-background px-6 py-4 shadow-[0_-8px_24px_oklch(0.16_0.005_230/6%)] sm:justify-between">
          <Button
            variant="ghost"
            className="rounded-full"
            disabled={busy}
            onClick={() => resolve.mutate(false)}
          >
            Not a duplicate
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="rounded-full"
              disabled={busy}
              onClick={() => resolve.mutate(true)}
            >
              <X className="size-4" />
              Reject as duplicate
            </Button>
            {onApprove && (
              <Button
                className="rounded-full bg-spring text-ink hover:bg-spring/80"
                disabled={busy}
                onClick={onApprove}
              >
                <Check className="size-4" />
                {approving ? "Publishing…" : "Approve anyway"}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Excerpt({ text }: { text: string | null }) {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return <span className="text-muted-foreground">No description</span>;
  return <span className="line-clamp-6 text-xs leading-[1.7] text-muted-foreground">{clean}</span>;
}

/** Other boards that listed the same role; they were linked automatically and never queued. */
export function AlsoListedOn({ job }: { job: BoardJob }) {
  const details = useDuplicateDetails(job.id);
  const linked = details.data?.linked ?? [];
  if (linked.length === 0) return null;
  return (
    <section aria-labelledby="also-listed" className="rounded-xl border p-4">
      <h3 id="also-listed" className="flex items-center gap-2 text-sm font-semibold">
        <Layers className="size-4" aria-hidden />
        Also listed on {linked.length} other {linked.length === 1 ? "board" : "boards"}
      </h3>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Linked automatically as duplicates. They were not added to the review queue.
      </p>
      <ul className="mt-2 space-y-1.5 text-sm">
        {linked.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-x-2">
            <a
              href={l.apply_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
            >
              {l.source}
              <ExternalLink className="size-3" aria-hidden />
            </a>
            <span className="text-xs text-muted-foreground">
              found {formatDate(l.first_seen_at)}
              {l.reasons?.length
                ? ` · ${l.reasons
                    .filter((r) => r.startsWith("same_") && r !== "same_employer")
                    .map((r) => (MATCH_REASON_LABELS[r] ?? r).toLowerCase())
                    .join(", ")}`
                : ""}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
