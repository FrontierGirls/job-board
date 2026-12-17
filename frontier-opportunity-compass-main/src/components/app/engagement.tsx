import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Flag, ThumbsDown, ThumbsUp } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type {
  ApplicationStatus,
  FeedbackReason,
  FellowPreferencesRow,
  JobFeedbackRow,
  ReportReason,
} from "@/lib/database.types";
import { errorMessage } from "@/lib/errors";
import { REGION_LABELS, WORKPLACE_LABELS, type BoardJob } from "@/lib/jobs";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

// Fellow engagement (20261217000200): application stages, feedback on a role, reporting a problem
// with an advert, and job preferences. Every write is a database function that only acts on the
// signed-in Fellow's own rows.

// ---------------------------------------------------------------- application stages

export const STAGES: { value: ApplicationStatus; label: string; tone: string }[] = [
  { value: "applied", label: "Applied", tone: "bg-spring text-ink" },
  { value: "interviewing", label: "Interviewing", tone: "bg-aqua text-ink" },
  { value: "offer", label: "Offer", tone: "bg-sunshine text-ink" },
  { value: "unsuccessful", label: "Unsuccessful", tone: "bg-muted text-muted-foreground" },
];
export const stageOf = (s: ApplicationStatus | null | undefined) =>
  STAGES.find((x) => x.value === s) ?? (STAGES[0] as (typeof STAGES)[number]);

export function useSetStage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ jobId, status }: { jobId: string; status: ApplicationStatus }) => {
      const { error } = await getSupabase().rpc("fellow_set_application_status", {
        p_job_id: jobId,
        p_status: status,
      });
      if (error) throw error;
      return status;
    },
    onSuccess: (status) => {
      toast.success(`Marked as ${stageOf(status).label.toLowerCase()}`);
      queryClient.invalidateQueries({ queryKey: ["fellow", "applications"] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

export function StageSelect({
  jobId,
  value,
  title,
  className,
}: {
  jobId: string;
  value: ApplicationStatus;
  title: string;
  className?: string;
}) {
  const setStage = useSetStage();
  const stage = stageOf(value);
  return (
    <Select
      value={value}
      disabled={setStage.isPending}
      onValueChange={(v) =>
        v !== value && setStage.mutate({ jobId, status: v as ApplicationStatus })
      }
    >
      <SelectTrigger
        aria-label={`Application stage for ${title}`}
        className={cn(
          "h-9 w-auto min-w-[9.5rem] rounded-full border-transparent font-medium focus-visible:ring-2 focus-visible:ring-ink active:scale-[0.98]",
          stage.tone,
          className,
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {STAGES.map((s) => (
          <SelectItem key={s.value} value={s.value}>
            {s.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// ---------------------------------------------------------------- feedback on a role

const FEEDBACK_REASONS: { value: FeedbackReason; label: string }[] = [
  { value: "too_senior", label: "Too senior for me" },
  { value: "wrong_location", label: "Wrong location" },
  { value: "wrong_field", label: "Not my field" },
  { value: "poor_advert", label: "Advert lacks detail" },
  { value: "other", label: "Something else" },
];

const FEEDBACK_KEY = ["fellow", "feedback"] as const;

function useMyFeedback() {
  return useQuery({
    queryKey: FEEDBACK_KEY,
    queryFn: async (): Promise<JobFeedbackRow[]> => {
      const { data, error } = await getSupabase()
        .from("job_feedback")
        .select("user_id, job_id, rating, reason, comment, created_at, updated_at");
      if (error) throw error;
      return (data ?? []) as JobFeedbackRow[];
    },
  });
}

function Chip({
  pressed,
  onClick,
  children,
  disabled,
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-transform duration-300 ease-[var(--ease-spring)] hover:-translate-y-0.5 hover:border-ink/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 active:scale-[0.97] disabled:opacity-60",
        pressed ? "border-ink bg-ink text-white" : "border-border bg-card text-ink",
      )}
    >
      {children}
    </button>
  );
}

/** "Was this role a good fit?" Quality feedback the Frontier team sees only as totals. */
export function FeedbackPanel({ job }: { job: BoardJob }) {
  const queryClient = useQueryClient();
  const mine = useMyFeedback();
  const current = mine.data?.find((f) => f.job_id === job.id);
  const [comment, setComment] = useState(current?.comment ?? "");
  useEffect(() => setComment(current?.comment ?? ""), [current?.comment, job.id]);

  const rate = useMutation({
    mutationFn: async (v: {
      rating: JobFeedbackRow["rating"];
      reason?: FeedbackReason | null;
      comment?: string | null;
    }) => {
      const { error } = await getSupabase().rpc("fellow_rate_job", {
        p_job_id: job.id,
        p_rating: v.rating,
        p_reason: v.reason ?? null,
        p_comment: v.comment ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Thanks for the feedback");
      queryClient.invalidateQueries({ queryKey: FEEDBACK_KEY });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const busy = rate.isPending || mine.isLoading;

  return (
    <section aria-labelledby="feedback-heading" className="rounded-xl border p-4">
      <h3 id="feedback-heading" className="text-sm font-semibold">
        Was this role a good fit for you?
      </h3>
      <p className="mt-0.5 text-xs leading-[1.7] text-muted-foreground">
        Helps the Frontier team find better roles. Only totals are shared, never your name.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Chip
          pressed={current?.rating === "good_fit"}
          disabled={busy}
          onClick={() => rate.mutate({ rating: "good_fit", comment: comment || null })}
        >
          <ThumbsUp className="size-4" aria-hidden />
          Good fit
        </Chip>
        <Chip
          pressed={current?.rating === "not_relevant"}
          disabled={busy}
          onClick={() =>
            rate.mutate({
              rating: "not_relevant",
              reason: current?.reason ?? null,
              comment: comment || null,
            })
          }
        >
          <ThumbsDown className="size-4" aria-hidden />
          Not relevant
        </Chip>
      </div>
      {current?.rating === "not_relevant" && (
        <fieldset className="mt-3">
          <legend className="text-xs font-medium text-muted-foreground">Why not?</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {FEEDBACK_REASONS.map((r) => (
              <Chip
                key={r.value}
                pressed={current.reason === r.value}
                disabled={busy}
                onClick={() =>
                  rate.mutate({ rating: "not_relevant", reason: r.value, comment: comment || null })
                }
              >
                {r.label}
              </Chip>
            ))}
          </div>
        </fieldset>
      )}
      {current && (
        <form
          className="mt-3 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            rate.mutate({
              rating: current.rating,
              reason: current.reason,
              comment: comment || null,
            });
          }}
        >
          <Label htmlFor="feedback-comment" className="text-xs text-muted-foreground">
            Anything else? (optional)
          </Label>
          <Textarea
            id="feedback-comment"
            value={comment}
            maxLength={500}
            rows={2}
            onChange={(e) => setComment(e.target.value)}
          />
          <Button
            type="submit"
            size="sm"
            variant="outline"
            className="rounded-full"
            disabled={busy || comment === (current.comment ?? "")}
          >
            Save comment
          </Button>
        </form>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- report a problem

const REPORT_REASONS: { value: ReportReason; label: string; help: string }[] = [
  { value: "broken_link", label: "The link is broken", help: "The Apply link gives an error." },
  {
    value: "outdated",
    label: "The advert is closed or outdated",
    help: "The employer has taken it down or it no longer accepts applications.",
  },
  {
    value: "inaccurate",
    label: "Details are wrong",
    help: "For example the location, pay or closing date.",
  },
  { value: "other", label: "Something else", help: "Tell us below." },
];

export function ReportButton({ job }: { job: BoardJob }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>("broken_link");
  const [note, setNote] = useState("");
  const report = useMutation({
    mutationFn: async () => {
      const { error } = await getSupabase().rpc("fellow_report_job", {
        p_job_id: job.id,
        p_reason: reason,
        p_note: note.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Thanks. The Frontier team will check this role.");
      setOpen(false);
      setNote("");
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-2 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink active:scale-[0.97]"
      >
        <Flag className="size-3.5" aria-hidden />
        Report a problem with this role
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Report a problem</DialogTitle>
            <DialogDescription>
              {job.title} · {job.company ?? "Employer not stated"}. The Frontier team checks every
              report. Your name is not shown to them.
            </DialogDescription>
          </DialogHeader>
          <form
            id="report-form"
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              report.mutate();
            }}
          >
            <RadioGroup
              value={reason}
              onValueChange={(v) => setReason(v as ReportReason)}
              aria-label="What is wrong?"
              className="gap-2"
            >
              {REPORT_REASONS.map((r) => (
                <Label
                  key={r.value}
                  htmlFor={`report-${r.value}`}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-xl border p-3 font-normal hover:border-ink/40",
                    reason === r.value && "border-ink bg-muted/60",
                  )}
                >
                  <RadioGroupItem id={`report-${r.value}`} value={r.value} className="mt-0.5" />
                  <span>
                    <span className="block text-sm font-medium">{r.label}</span>
                    <span className="block text-xs text-muted-foreground">{r.help}</span>
                  </span>
                </Label>
              ))}
            </RadioGroup>
            <div className="space-y-1.5">
              <Label htmlFor="report-note">Details (optional)</Label>
              <Textarea
                id="report-note"
                value={note}
                maxLength={500}
                rows={3}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </form>
          <DialogFooter className="gap-2">
            <Button variant="ghost" className="rounded-full" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="report-form"
              className="rounded-full"
              disabled={report.isPending || (reason === "other" && !note.trim())}
            >
              {report.isPending ? "Sending…" : "Send report"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ---------------------------------------------------------------- job preferences

const PREFS_KEY = ["fellow", "preferences"] as const;

export type Preferences = Pick<
  FellowPreferencesRow,
  "role_families" | "regions" | "workplace_types"
>;

export function useMyPreferences() {
  return useQuery({
    queryKey: PREFS_KEY,
    queryFn: async (): Promise<Preferences | null> => {
      const { data, error } = await getSupabase()
        .from("fellow_preferences")
        .select("role_families, regions, workplace_types")
        .maybeSingle();
      if (error) throw error;
      return (data as Preferences | null) ?? null;
    },
  });
}

export const hasPreferences = (p: Preferences | null | undefined): p is Preferences =>
  !!p && p.role_families.length + p.regions.length + p.workplace_types.length > 0;

/**
 * Whether a role matches every kind of preference the Fellow set (a kind left empty matches
 * anything). Remote UK roles count for a Fellow who prefers remote work whatever region they chose.
 */
export function matchesPreferences(
  j: Pick<BoardJob, "role_family" | "region" | "workplace_type">,
  p: Preferences,
): boolean {
  const family = p.role_families.length === 0 || p.role_families.includes(j.role_family ?? "");
  const region =
    p.regions.length === 0 ||
    p.regions.includes(j.region) ||
    (j.region === "uk_remote" && p.workplace_types.includes("remote"));
  const workplace = p.workplace_types.length === 0 || p.workplace_types.includes(j.workplace_type);
  return family && region && workplace;
}

function ChipGroup({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: { value: string; label: string }[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o.value);
          return (
            <Chip
              key={o.value}
              pressed={on}
              onClick={() =>
                onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])
              }
            >
              {o.label}
            </Chip>
          );
        })}
      </div>
    </fieldset>
  );
}

export function PreferencesForm() {
  const queryClient = useQueryClient();
  const prefs = useMyPreferences();
  const options = useQuery({
    queryKey: ["fellow", "preference-options"],
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc("fellow_preference_options");
      if (error) throw error;
      return data as { role_families: string[]; regions: string[]; workplace_types: string[] };
    },
    staleTime: 10 * 60_000,
  });
  const [draft, setDraft] = useState<Preferences>({
    role_families: [],
    regions: [],
    workplace_types: [],
  });
  useEffect(() => {
    if (prefs.data) setDraft(prefs.data);
  }, [prefs.data]);

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await getSupabase().rpc("fellow_set_preferences", {
        p_role_families: draft.role_families,
        p_regions: draft.regions,
        p_workplace_types: draft.workplace_types,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Preferences saved");
      queryClient.invalidateQueries({ queryKey: PREFS_KEY });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (prefs.isError || options.isError)
    return <p className="text-sm text-destructive">{errorMessage(prefs.error ?? options.error)}</p>;
  if (prefs.isLoading || options.isLoading)
    return <p className="text-sm text-muted-foreground">Loading your preferences…</p>;

  const saved = prefs.data ?? { role_families: [], regions: [], workplace_types: [] };
  const same = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();
  const unchanged =
    same(saved.role_families, draft.role_families) &&
    same(saved.regions, draft.regions) &&
    same(saved.workplace_types, draft.workplace_types);

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <ChipGroup
        legend="Categories"
        options={(options.data?.role_families ?? []).map((f) => ({ value: f, label: f }))}
        value={draft.role_families}
        onChange={(v) => setDraft((d) => ({ ...d, role_families: v }))}
      />
      <ChipGroup
        legend="Locations"
        options={(options.data?.regions ?? []).map((r) => ({
          value: r,
          label: REGION_LABELS[r] ?? r,
        }))}
        value={draft.regions}
        onChange={(v) => setDraft((d) => ({ ...d, regions: v as Preferences["regions"] }))}
      />
      <ChipGroup
        legend="Work arrangements"
        options={(options.data?.workplace_types ?? []).map((w) => ({
          value: w,
          label: WORKPLACE_LABELS[w] ?? w,
        }))}
        value={draft.workplace_types}
        onChange={(v) =>
          setDraft((d) => ({ ...d, workplace_types: v as Preferences["workplace_types"] }))
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="rounded-full" disabled={save.isPending || unchanged}>
          {save.isPending ? "Saving…" : "Save preferences"}
        </Button>
        <p className="text-xs text-muted-foreground">
          Roles that match are shown first and can be filtered on the board.
        </p>
      </div>
    </form>
  );
}
