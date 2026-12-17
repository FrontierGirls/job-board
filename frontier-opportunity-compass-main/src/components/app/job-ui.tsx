import {
  Building2,
  BriefcaseBusiness,
  CalendarDays,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Flag,
  GraduationCap,
  Languages,
  Link2,
  MapPin,
  PoundSterling,
  RotateCcw,
  Search,
  ShieldCheck,
  Timer,
} from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { JobStatus } from "@/lib/database.types";
import {
  EMPTY_FILTERS,
  FLAG_LABELS,
  OPPORTUNITY_LABELS,
  SENIORITY_LABELS,
  SPONSORSHIP_LABELS,
  SORT_OPTIONS,
  STATUS_LABELS,
  UK_ELIGIBILITY_LABELS,
  WORKPLACE_LABELS,
  daysUntil,
  allLocations,
  eligibilitySummary,
  jobTypeLabel,
  excerpt,
  experienceLabel,
  payLabel,
  formatDate,
  isExpiringSoon,
  label,
  locationLabel,
  companyTone,
  monogram,
  postedAgo,
  type BoardJob,
  type FilterOptions,
  type Filters,
} from "@/lib/jobs";
import { cn } from "@/lib/utils";

export const statusStyle: Record<JobStatus, string> = {
  published: "bg-spring text-ink",
  pending: "bg-sunshine text-ink",
  rejected: "bg-muted text-muted-foreground line-through",
  archived: "bg-muted text-muted-foreground",
  expired: "bg-destructive/15 text-destructive",
};

export function Pill({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function DeadlineBadge({ job }: { job: Pick<BoardJob, "deadline"> }) {
  const d = daysUntil(job.deadline);
  if (d === null)
    return (
      <Pill className="border border-dashed border-border bg-card text-muted-foreground">
        Deadline not stated
      </Pill>
    );
  const closes = `Closes ${formatDate(job.deadline)}`;
  if (d < 0)
    return (
      <Pill className="bg-destructive text-destructive-foreground">
        Closed {formatDate(job.deadline)}
      </Pill>
    );
  if (isExpiringSoon(job))
    return (
      <Pill className="bg-bubblegum text-ink">
        <Clock3 className="size-3" />
        {closes} · {d === 0 ? "today" : `${d} ${d === 1 ? "day" : "days"} left`}
      </Pill>
    );
  return (
    <Pill className="bg-secondary text-foreground">
      {closes} · {d} days left
    </Pill>
  );
}

function FilterSelect({
  label: name,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        className={cn("h-9 w-full rounded-full bg-card", value !== "All" && "border-ink bg-aqua")}
        aria-label={name}
      >
        <span className="mr-1 text-xs text-muted-foreground">{name}:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="All">All</SelectItem>
        {options.map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function KpiGrid({
  items,
  columns,
}: {
  items: { label: string; value: ReactNode; tone: string }[];
  columns: 3 | 4;
}) {
  return (
    <section
      className={cn("grid grid-cols-2 gap-3", columns === 4 ? "lg:grid-cols-4" : "sm:grid-cols-3")}
    >
      {items.map((k) => (
        <div
          key={k.label}
          className="relative overflow-hidden rounded-2xl border bg-card p-4 shadow-card sm:p-5"
        >
          <span className={cn("absolute inset-x-0 top-0 h-1.5", k.tone)} />
          <p className="text-xs font-medium text-muted-foreground sm:text-sm">{k.label}</p>
          <p className="mt-2 font-display text-3xl font-bold sm:text-4xl">{k.value}</p>
        </div>
      ))}
    </section>
  );
}

// Literal class names so Tailwind can see them.
const GRID_COLS: Record<number, string> = {
  4: "lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]",
  5: "lg:grid-cols-[repeat(5,minmax(0,1fr))_auto]",
  6: "lg:grid-cols-[repeat(6,minmax(0,1fr))_auto]",
  7: "lg:grid-cols-[repeat(7,minmax(0,1fr))_auto]",
};

export function FilterBar({
  filters,
  setFilters,
  options,
  showStatus,
  familyLabel = "Family",
  showWorkplace = true,
  showSort = false,
  showSearch = true,
}: {
  filters: Filters;
  setFilters: (f: Filters | ((f: Filters) => Filters)) => void;
  options: FilterOptions;
  showStatus: boolean;
  familyLabel?: string;
  showWorkplace?: boolean;
  /** Show the "Sort by" control (Most relevant, Newest, Deadline: closing soonest / latest). */
  showSort?: boolean;
  /** Hide the keyword box when the page shows its own search field. */
  showSearch?: boolean;
}) {
  const selects = 3 + (showWorkplace ? 1 : 0) + (showStatus ? 1 : 0) + (showSort ? 1 : 0);
  const setF = (k: keyof Filters) => (v: string) => setFilters((f) => ({ ...f, [k]: v }));
  return (
    <div className="rounded-2xl border bg-card p-3 shadow-card sm:p-4">
      {showSearch && (
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filters.q}
            onChange={(e) => setF("q")(e.target.value)}
            placeholder="Search roles, companies or places…"
            aria-label="Search opportunities"
            className="h-10 rounded-full pl-9"
          />
        </div>
      )}
      <div
        className={cn(
          showSearch && "mt-3",
          "grid grid-cols-1 gap-2 sm:grid-cols-2",
          GRID_COLS[selects],
        )}
      >
        <FilterSelect
          label={familyLabel}
          value={filters.family}
          options={options.family}
          onChange={setF("family")}
        />
        <FilterSelect
          label="Location"
          value={filters.location}
          options={options.location}
          onChange={setF("location")}
        />
        <FilterSelect
          label="Type"
          value={filters.type}
          options={options.type}
          onChange={setF("type")}
        />
        {showWorkplace && (
          <FilterSelect
            label="Workplace"
            value={filters.workplace}
            options={options.workplace}
            onChange={setF("workplace")}
          />
        )}
        {showStatus && (
          <FilterSelect
            label="Status"
            value={filters.status}
            options={options.status}
            onChange={setF("status")}
          />
        )}
        {showSort && (
          <Select value={filters.sort} onValueChange={setF("sort")}>
            <SelectTrigger
              className="h-9 w-full rounded-full border-ink bg-card"
              aria-label="Sort by"
            >
              <span className="mr-1 text-xs text-muted-foreground">Sort by:</span>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((o) => (
                <SelectItem key={o} value={o}>
                  {o}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Button
          variant="ghost"
          className="h-9 rounded-full"
          onClick={() => setFilters((f) => ({ ...EMPTY_FILTERS, status: f.status }))}
        >
          <RotateCcw className="size-4" />
          Reset Filters
        </Button>
      </div>
    </div>
  );
}

export function AppliedPill({ appliedAt }: { appliedAt: string }) {
  return (
    <Pill className="bg-spring text-ink">
      <CheckCircle2 className="size-3" />
      Applied {formatDate(appliedAt)}
    </Pill>
  );
}

function FitPill({ score }: { score: number | null | undefined }) {
  return (
    <Pill className="bg-ink text-spring">
      <span title="How closely the role fits a Fellow (role, level, experience asked, skills, location, eligibility). Admins only.">
        {score == null ? "No score" : `${score}% fit`}
      </span>
    </Pill>
  );
}

const FIT_PARTS: [string, string, number][] = [
  ["role_match", "Role matches a target job title", 20],
  ["category", "Core fellowship area (AI, automation, transformation)", 15],
  ["skills", "Skills from the training", 20],
  ["level", "Entry, junior or mid level", 15],
  ["experience", "Experience asked for", 10],
  ["location", "London, North West or UK remote", 10],
  ["uk_eligibility", "Open to UK applicants", 10],
  ["barriers", "Clearance, PhD or other language required", 0],
];

/** Why a role scored what it did (admins only). */
function FitBreakdown({ breakdown }: { breakdown: unknown }) {
  const parts = (breakdown ?? {}) as Record<string, number>;
  if (Object.keys(parts).length === 0) return null;
  return (
    <details className="mt-3 rounded-lg bg-muted/60 p-3 text-sm">
      <summary className="cursor-pointer rounded font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink">
        How the fit score is made up
      </summary>
      <dl className="mt-2 space-y-1">
        {FIT_PARTS.filter(([k]) => k in parts).map(([k, name, max]) => (
          <div key={k} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{name}</dt>
            <dd className="font-medium tabular-nums">
              {parts[k]}
              {max > 0 && <span className="text-muted-foreground"> / {max}</span>}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">
        Freshness, closing date and review flags are shown separately and do not change the fit.
      </p>
    </details>
  );
}

/** Employer monogram tile in a stable brand colour (no logos are stored for employers). */
export function CompanyTile({
  company,
  className,
}: {
  company: string | null | undefined;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-12 shrink-0 place-items-center rounded-2xl font-display text-base font-bold tracking-[-0.02em] text-ink shadow-[inset_0_0_0_1px_oklch(0_0_0/6%)]",
        companyTone(company),
        className,
      )}
    >
      {monogram(company)}
    </span>
  );
}

function Fact({ icon: Icon, children }: { icon: typeof MapPin; children: ReactNode }) {
  return (
    <li className="inline-flex items-center gap-1.5 text-[0.8125rem] text-muted-foreground">
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {children}
    </li>
  );
}

/**
 * One role. `admin` switches on internal fields (status, fit score, review flags), which are only
 * present on rows admins load from `jobs`; Fellow rows from `fellow_jobs` never contain them.
 */
export function JobCard({
  job,
  admin,
  onOpen,
  actions,
  appliedAt,
  onApply,
  corner,
}: {
  job: BoardJob;
  admin: boolean;
  onOpen: () => void;
  actions?: ReactNode;
  /** When the signed-in Fellow marked this role as applied. */
  appliedAt?: string | undefined;
  /** Called when the Apply link is clicked (the link still opens in a new tab). */
  onApply?: (() => void) | undefined;
  /** Top-right control, e.g. the Save bookmark. */
  corner?: ReactNode;
}) {
  const muted =
    admin && (job.status === "rejected" || job.status === "archived" || job.status === "expired");
  return (
    <article
      className={cn(
        "group relative flex min-w-0 flex-col rounded-2xl border border-border/70 bg-card p-5 shadow-[0_1px_2px_oklch(0.16_0.005_230/4%)] transition-transform duration-500 ease-[var(--ease-spring)] hover:-translate-y-0.5 hover:border-ink/25 hover:shadow-lift sm:p-6",
        muted && "opacity-70",
      )}
    >
      <div className="flex items-start gap-3">
        <CompanyTile company={job.company} className="size-11 rounded-xl text-sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink">
            {job.company ?? "Employer not stated"}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">{postedAgo(job.posted_at)}</p>
        </div>
        {admin && <FitPill score={job.fit_score} />}
        {corner}
      </div>

      {(admin || appliedAt) && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {admin && job.status && (
            <Pill className={statusStyle[job.status]}>{STATUS_LABELS[job.status]}</Pill>
          )}
          {admin && job.is_manual && (
            <Pill className="border border-border bg-card text-muted-foreground">Manual</Pill>
          )}
          {appliedAt && <AppliedPill appliedAt={appliedAt} />}
        </div>
      )}

      <h2 className="mt-4 font-display text-[1.2rem] font-medium leading-snug tracking-[-0.02em]">
        {/* The title button covers the card so the whole card is clickable and keyboard-accessible. */}
        <button
          type="button"
          onClick={onOpen}
          className="text-left decoration-1 underline-offset-4 after:absolute after:inset-0 after:rounded-2xl group-hover:underline focus-visible:underline focus-visible:outline-none focus-visible:after:ring-[3px] focus-visible:after:ring-inset focus-visible:after:ring-ink"
        >
          {job.title}
        </button>
      </h2>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5" aria-label="Key facts">
        <Fact icon={MapPin}>{locationLabel(job)}</Fact>
        {/* "Job" alone says nothing, so the card only shows a type the advert states. */}
        {jobTypeLabel(job) !== "Job" && <Fact icon={BriefcaseBusiness}>{jobTypeLabel(job)}</Fact>}
        {job.workplace_type && job.workplace_type !== "unknown" && (
          <Fact icon={Building2}>{label(WORKPLACE_LABELS, job.workplace_type)}</Fact>
        )}
        {job.seniority && job.seniority !== "unknown" && (
          <Fact icon={GraduationCap}>{label(SENIORITY_LABELS, job.seniority)}</Fact>
        )}
        {payLabel(job) && <Fact icon={PoundSterling}>{payLabel(job)}</Fact>}
        {experienceLabel(job) && <Fact icon={Timer}>{experienceLabel(job)}</Fact>}
      </ul>

      {admin && job.review_flags && job.review_flags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {job.review_flags.map((f) => (
            <Pill key={f} className="bg-sunshine/60 text-ink">
              <Flag className="size-3" />
              {label(FLAG_LABELS, f)}
            </Pill>
          ))}
        </div>
      )}

      <p className="mb-5 mt-3 line-clamp-2 break-words text-sm leading-[1.7] text-muted-foreground">
        {excerpt(job.description)}
      </p>

      <div className="relative z-10 mt-auto flex flex-wrap items-center gap-2 border-t border-border/60 pt-4">
        {job.role_family && (
          <span className="mr-auto inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-ink/70">
            <span className="size-1.5 shrink-0 rounded-full bg-bubblegum" aria-hidden />
            <span className="truncate">{job.role_family}</span>
          </span>
        )}
        {(admin || job.deadline) && <DeadlineBadge job={job} />}
        {actions}
        <Button
          asChild
          size="sm"
          className="h-9 rounded-full px-4 transition-transform duration-300 ease-[var(--ease-spring)] hover:-translate-y-0.5 active:scale-[0.97]"
        >
          <a href={job.apply_url} target="_blank" rel="noopener noreferrer" onClick={onApply}>
            Apply
            <span className="sr-only"> (opens the employer's site in a new tab)</span>
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        </Button>
      </div>
    </article>
  );
}

export function JobSheet({
  job,
  admin,
  onClose,
  actions,
  appliedAt,
  onApply,
  extras,
}: {
  job: BoardJob | null;
  admin: boolean;
  onClose: () => void;
  actions?: ReactNode;
  appliedAt?: string | undefined;
  onApply?: (() => void) | undefined;
  /** Extra panels above the actions, e.g. the Fellow's application stage and feedback. */
  extras?: ReactNode;
}) {
  // The panel opens from state, not a Radix trigger, so remember what had focus (the card's title)
  // and put focus back there when it closes.
  const returnTo = useRef<HTMLElement | null>(null);
  const isOpen = !!job;
  useEffect(() => {
    if (isOpen && document.activeElement instanceof HTMLElement) {
      returnTo.current = document.activeElement;
    }
  }, [isOpen]);
  return (
    <Sheet open={isOpen} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        className="w-full overflow-y-auto sm:max-w-lg"
        onCloseAutoFocus={(e) => {
          if (returnTo.current?.isConnected) {
            e.preventDefault();
            returnTo.current.focus();
          }
        }}
      >
        {job && (
          <>
            <SheetHeader className="text-left">
              <div className="flex flex-wrap gap-1.5">
                {admin && job.status && (
                  <Pill className={statusStyle[job.status]}>{STATUS_LABELS[job.status]}</Pill>
                )}
                {admin && <FitPill score={job.fit_score} />}
                {appliedAt && <AppliedPill appliedAt={appliedAt} />}
                <DeadlineBadge job={job} />
              </div>
              <div className="mt-3 flex items-center gap-3">
                <CompanyTile company={job.company} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {job.company ?? "Employer not stated"}
                  </p>
                  <p className="text-xs text-muted-foreground">{postedAgo(job.posted_at)}</p>
                </div>
              </div>
              <SheetTitle className="font-display text-[1.75rem] leading-tight tracking-[-0.03em]">
                {job.title}
              </SheetTitle>
              <SheetDescription>
                {[job.company ?? "Employer not stated", locationLabel(job), job.role_family]
                  .filter(Boolean)
                  .join(" · ")}
              </SheetDescription>
            </SheetHeader>
            <div className="space-y-6 px-4 pb-6">
              <dl className="grid grid-cols-2 gap-4 rounded-xl bg-muted/60 p-4 text-sm">
                <div>
                  <dt className="text-muted-foreground">Salary / Pay Scale</dt>
                  <dd className="mt-1 font-medium">{payLabel(job) ?? "Not stated"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Job Type</dt>
                  <dd className="mt-1 font-medium">
                    {[
                      jobTypeLabel(job) === "Job" ? null : jobTypeLabel(job),
                      job.employment_basis === "permanent" ? "Permanent" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Not stated"}
                  </dd>
                </div>
                {allLocations(job).length > 0 && (
                  <div className="col-span-2">
                    <dt className="text-muted-foreground">Locations in the advert</dt>
                    <dd className="mt-1 font-medium">
                      {allLocations(job).slice(0, 12).join(", ")}
                      {allLocations(job).length > 12 &&
                        ` and ${allLocations(job).length - 12} more`}
                    </dd>
                  </div>
                )}
                <div className="col-span-2">
                  <dt className="text-muted-foreground">Eligibility</dt>
                  <dd className="mt-1 font-medium">{eligibilitySummary(job)}</dd>
                </div>
              </dl>

              <Requirements job={job} />

              {admin && (
                <section className="rounded-xl border p-4">
                  <h3 className="text-sm font-semibold">Review information (admins only)</h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Pill
                      className={
                        job.link_status === "ok"
                          ? "bg-spring text-ink"
                          : "bg-muted text-muted-foreground"
                      }
                    >
                      <Link2 className="size-3" />
                      Link: {job.link_status ?? "unchecked"}
                    </Pill>
                    <Pill
                      className={
                        job.verification_status === "verified"
                          ? "bg-spring text-ink"
                          : "bg-muted text-muted-foreground"
                      }
                    >
                      <ShieldCheck className="size-3" />
                      {job.verification_status === "verified"
                        ? "Checklist complete"
                        : `Verification: ${job.verification_status ?? "unverified"}`}
                    </Pill>
                    <Pill className="bg-muted text-muted-foreground">
                      {label(UK_ELIGIBILITY_LABELS, job.uk_eligibility)}
                    </Pill>
                  </div>
                  {job.review_flags && job.review_flags.length > 0 && (
                    <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
                      {job.review_flags.map((f) => (
                        <li key={f}>{label(FLAG_LABELS, f)}</li>
                      ))}
                    </ul>
                  )}
                  <FitBreakdown breakdown={job.fit_breakdown} />
                  <p className="mt-3 text-xs text-muted-foreground">
                    Source: {job.source?.name ?? "—"} · First seen {formatDate(job.first_seen_at)}
                  </p>
                </section>
              )}

              <section>
                <h3 className="text-sm font-semibold">Full description</h3>
                <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                  {job.description?.trim() ||
                    "No description provided. Open the advert for full details."}
                </p>
              </section>
              <section className="rounded-xl bg-sunshine/40 p-4">
                <h3 className="text-sm font-semibold">Eligibility notes</h3>
                <p className="mt-1 whitespace-pre-line text-sm leading-relaxed">
                  {job.eligibility_notes?.trim() ||
                    "The employer has not stated eligibility details. Check the advert before applying."}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {label(SPONSORSHIP_LABELS, job.sponsorship)}
                </p>
              </section>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">Posted</dt>
                  <dd className="font-medium">
                    {job.posted_at ? formatDate(job.posted_at) : "Not stated"}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Deadline</dt>
                  <dd className="font-medium">
                    {job.deadline ? formatDate(job.deadline) : "Not stated"}
                  </dd>
                </div>
              </dl>
              {job.source_attribution && (
                <p className="text-xs text-muted-foreground">{job.source_attribution}</p>
              )}
              {extras}
              <div className="flex flex-wrap gap-2">
                {actions}
                <Button asChild className={cn("rounded-full", !admin && "flex-1")}>
                  <a
                    href={job.apply_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={onApply}
                  >
                    Apply
                    <span className="sr-only"> (opens the employer's site in a new tab)</span>
                    <ExternalLink className="size-4" aria-hidden />
                  </a>
                </Button>
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** What the advert asks for, read from its own words. Hidden when it states none of it. */
function Requirements({ job }: { job: BoardJob }) {
  const experience = experienceLabel(job);
  const qualifications = job.qualifications ?? [];
  const languages = job.languages ?? [];
  if (!experience && qualifications.length === 0 && languages.length === 0) return null;
  return (
    <section aria-labelledby="requirements-heading" className="rounded-xl border p-4">
      <h3 id="requirements-heading" className="text-sm font-semibold">
        What the advert asks for
      </h3>
      <ul className="mt-2 space-y-2 text-sm">
        {experience && (
          <li className="flex items-start gap-2">
            <Timer className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            {experience}
          </li>
        )}
        {qualifications.length > 0 && (
          <li className="flex items-start gap-2">
            <GraduationCap className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span>
              <span className="sr-only">Required qualifications: </span>
              {qualifications.join(", ")}
            </span>
          </li>
        )}
        {languages.length > 0 && (
          <li className="flex items-start gap-2">
            <Languages className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span>
              {languages.length === 1 ? "Language" : "Languages"}: {languages.join(", ")}
            </span>
          </li>
        )}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">
        Read from the advert. Check the employer's page for the full requirements.
      </p>
    </section>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="mt-4 rounded-2xl border border-dashed bg-card p-12 text-center">
      <p className="font-display text-xl font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
