import { ExternalLink, Flag, Star } from "lucide-react";
import { useEffect, useState } from "react";

import { DeadlineBadge, Pill, statusStyle } from "@/components/app/job-ui";
import { ModerationActions } from "@/components/app/moderation";
import { Button } from "@/components/ui/button";
import {
  FLAG_LABELS,
  STATUS_LABELS,
  formatDate,
  jobTypeLabel,
  label,
  locationLabel,
  type BoardJob,
} from "@/lib/jobs";
import { cn } from "@/lib/utils";

/**
 * Compact review list for admins: one row per role, so a queue of 30 can be scanned and decided
 * quickly. Full details (description, salary, eligibility, history) open in the side panel.
 */
export function ReviewList({
  jobs,
  onOpen,
  showStatus,
}: {
  jobs: BoardJob[];
  onOpen: (id: string) => void;
  showStatus: boolean;
}) {
  // Progressive loading: a page of rows at a time, so long lists stay quick to scan.
  const [shown, setShown] = useState(PAGE_SIZE);
  const first = jobs[0]?.id;
  useEffect(() => setShown(PAGE_SIZE), [first, jobs.length]);
  return (
    <>
      <ul
        aria-label="Opportunities"
        className="divide-y overflow-hidden rounded-2xl border bg-card shadow-card"
      >
        {jobs.slice(0, shown).map((j) => (
          <ReviewRow key={j.id} job={j} onOpen={() => onOpen(j.id)} showStatus={showStatus} />
        ))}
      </ul>
      {jobs.length > shown && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <p className="text-sm text-muted-foreground">
            Showing {shown} of {jobs.length}
          </p>
          <Button
            variant="outline"
            className="rounded-full"
            onClick={() => setShown((n) => n + PAGE_SIZE)}
          >
            Show {Math.min(PAGE_SIZE, jobs.length - shown)} more
          </Button>
        </div>
      )}
    </>
  );
}

const PAGE_SIZE = 25;

function ReviewRow({
  job,
  onOpen,
  showStatus,
}: {
  job: BoardJob;
  onOpen: () => void;
  showStatus: boolean;
}) {
  // "No closing date" is already shown by the deadline badge, so it is not repeated as a flag.
  const flags = (job.review_flags ?? []).filter((f) => f !== "unknown_deadline");
  const muted = job.status === "rejected" || job.status === "archived" || job.status === "expired";
  const meta = [
    job.company ?? "Employer not stated",
    locationLabel(job),
    job.role_family,
    jobTypeLabel(job) !== "Job" ? jobTypeLabel(job) : null,
  ].filter(Boolean);

  return (
    <li
      className={cn(
        "group flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:px-5 lg:flex-row lg:items-center lg:gap-6",
        muted && "opacity-70",
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {showStatus && job.status && (
            <Pill className={statusStyle[job.status]}>{STATUS_LABELS[job.status]}</Pill>
          )}
          <h3 className="min-w-0 font-semibold leading-snug">
            <button
              type="button"
              onClick={onOpen}
              className="rounded text-left underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
            >
              {job.title}
            </button>
          </h3>
          {job.fit_score != null && (
            <span
              className="rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold text-spring"
              title="How closely the role fits a Fellow (admins only). Open the role for the breakdown."
            >
              {job.fit_score}% fit
            </span>
          )}
          {job.priority_employer && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-sunshine px-2 py-0.5 text-[11px] font-semibold text-ink"
              title={`${job.priority_employer.name} is a client priority employer`}
            >
              <Star className="size-3 fill-ink" aria-hidden />
              Priority Employer
            </span>
          )}
          {job.is_manual && <span className="text-xs text-muted-foreground">Added by hand</span>}
        </div>
        <p className="mt-1 truncate text-sm text-muted-foreground">{meta.join(" · ")}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
          <span>
            {job.posted_at ? `Posted ${formatDate(job.posted_at)}` : "Posting date unknown"}
          </span>
          <DeadlineBadge job={job} />
          {flags.map((f) => (
            <span key={f} className="inline-flex items-center gap-1 text-ink">
              <Flag className="size-3 fill-sunshine text-ink" aria-hidden />
              {label(FLAG_LABELS, f)}
            </span>
          ))}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <ModerationActions job={job} />
        <Button
          asChild
          size="icon"
          variant="ghost"
          className="size-8 rounded-full"
          aria-label={`Open the advert for ${job.title} in a new tab`}
          title="Open the advert"
        >
          <a href={job.apply_url} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="size-4" />
          </a>
        </Button>
      </div>
    </li>
  );
}
