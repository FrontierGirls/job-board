import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  EMPTY_DETAILS_FORM,
  EMPTY_JOB_FORM,
  changedFields,
  createPayload,
  detailChanges,
  detailsToForm,
  jobToForm,
  validateDetailsForm,
  validateJobForm,
  type DetailField,
  type DetailsForm,
  type EditableJobField,
  type JobForm,
} from "@/lib/admin";
import type { JobRow } from "@/lib/database.types";
import { errorMessage } from "@/lib/errors";
import {
  EMPLOYMENT_BASIS_LABELS,
  OPPORTUNITY_LABELS,
  PAY_PERIOD_LABELS,
  WORKING_HOURS_LABELS,
  REGION_LABELS,
  SENIORITY_LABELS,
  SPONSORSHIP_LABELS,
  UK_ELIGIBILITY_LABELS,
  WORKPLACE_LABELS,
  formatDate,
} from "@/lib/jobs";
import { useRoleFamilies } from "@/lib/role-families";
import { getSupabase } from "@/lib/supabase";

const NONE = "__none__";

function useJobRow(jobId: string | null) {
  return useQuery({
    queryKey: ["admin", "job", jobId],
    enabled: Boolean(jobId),
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("jobs")
        .select("*")
        .eq("id", jobId as string)
        .single();
      if (error) throw error;
      return data as JobRow;
    },
  });
}

/**
 * Create (jobId = null) or edit a role. Creation goes through admin_create_job (status pending,
 * source "manual"); edits through admin_update_job, which locks edited fields so later discovery
 * runs never overwrite them. Neither publishes: approval stays a separate, checklist-based step.
 */
export function JobEditorDialog({
  jobId,
  open,
  onOpenChange,
}: {
  jobId: string | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const creating = jobId === null;
  const row = useJobRow(open ? jobId : null);
  const families = useRoleFamilies();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<JobForm>(EMPTY_JOB_FORM);
  const [details, setDetails] = useState<DetailsForm>(EMPTY_DETAILS_FORM);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setProblem(null);
    if (creating) {
      setForm(EMPTY_JOB_FORM);
      setDetails(EMPTY_DETAILS_FORM);
    } else if (row.data) {
      setForm(jobToForm(row.data));
      setDetails(detailsToForm(row.data));
    }
  }, [open, creating, row.data]);

  const save = useMutation({
    mutationFn: async () => {
      const supabase = getSupabase();
      if (creating) {
        const { data, error } = await supabase.rpc("admin_create_job", {
          p_job: createPayload(form),
        });
        if (error) throw error;
        const extra = detailChanges({}, details);
        if (Object.keys(extra).length > 0) {
          const { error: detailError } = await supabase.rpc("admin_update_job", {
            p_job_id: (data as JobRow).id,
            p_changes: extra,
          });
          if (detailError) throw detailError;
        }
        return "Added to Review as pending. Approve it to publish it to Fellows.";
      }
      const changes = {
        ...changedFields(row.data ?? {}, form),
        ...detailChanges(row.data ?? {}, details),
      };
      const n = Object.keys(changes).length;
      if (n === 0) return "No changes to save.";
      const { error } = await supabase.rpc("admin_update_job", {
        p_job_id: jobId,
        p_changes: changes,
      });
      if (error) throw error;
      return `Saved ${n} change${n === 1 ? "" : "s"}. Edited fields will not be overwritten by discovery.`;
    },
    onSuccess: (message) => {
      toast.success(message);
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      queryClient.invalidateQueries({ queryKey: ["fellow"] });
      onOpenChange(false);
    },
    onError: (err) => setProblem(errorMessage(err)),
  });

  const submit = () => {
    const invalid = validateJobForm(form) ?? validateDetailsForm(details);
    if (invalid) return setProblem(invalid);
    setProblem(null);
    save.mutate();
  };

  const set = (k: EditableJobField) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const text = (k: EditableJobField, label: string, props: Record<string, unknown> = {}) => (
    <Field label={label} htmlFor={`job-${k}`}>
      <Input id={`job-${k}`} value={form[k]} onChange={(e) => set(k)(e.target.value)} {...props} />
    </Field>
  );
  const choice = (k: EditableJobField, label: string, options: Record<string, string>) => (
    <Field label={label} htmlFor={`job-${k}`}>
      <Select value={form[k]} onValueChange={set(k)}>
        <SelectTrigger id={`job-${k}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(options).map(([value, name]) => (
            <SelectItem key={value} value={value}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );

  const setD = (k: DetailField) => (v: string) => setDetails((d) => ({ ...d, [k]: v }));
  const detailText = (k: DetailField, label: string, props: Record<string, unknown> = {}) => (
    <Field label={label} htmlFor={`job-${k}`}>
      <Input
        id={`job-${k}`}
        value={details[k]}
        onChange={(e) => setD(k)(e.target.value)}
        {...props}
      />
    </Field>
  );
  const detailChoice = (k: DetailField, label: string, options: Record<string, string>) => (
    <Field label={label} htmlFor={`job-${k}`}>
      <Select value={details[k]} onValueChange={setD(k)}>
        <SelectTrigger id={`job-${k}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(options).map(([value, name]) => (
            <SelectItem key={value} value={value}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );

  const familyOptions = families.data ?? [];
  const loading = !creating && row.isLoading;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">
            {creating ? "Add an opportunity" : "Edit opportunity"}
          </DialogTitle>
          <DialogDescription>
            {creating
              ? "For roles found by hand (job-alert emails, employer sites, partners). It goes to Review as pending: nothing is shown to Fellows until you approve it."
              : "Fields you change here are locked, so later discovery runs will not overwrite them. Leave anything you could not confirm blank."}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : row.isError ? (
          <p className="text-sm">{errorMessage(row.error)}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">{text("title", "Job title *", { required: true })}</div>
            {text("company", "Employer")}
            {text("location", "Location as advertised", {
              placeholder: "e.g. Manchester (hybrid)",
            })}
            <div className="sm:col-span-2">
              {text("apply_url", "Application link *", {
                type: "url",
                placeholder: "https://",
                required: true,
              })}
            </div>
            {choice("region", "Region", REGION_LABELS)}
            {choice("workplace_type", "Workplace", WORKPLACE_LABELS)}
            {choice("opportunity_type", "Opportunity type", OPPORTUNITY_LABELS)}
            {choice("seniority", "Level", SENIORITY_LABELS)}
            <Field label="Category" htmlFor="job-role_family">
              <Select
                value={form.role_family || NONE}
                onValueChange={(v) => set("role_family")(v === NONE ? "" : v)}
              >
                <SelectTrigger id="job-role_family">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Not set</SelectItem>
                  {[...new Set([...familyOptions, form.role_family].filter(Boolean))].map((f) => (
                    <SelectItem key={f} value={f}>
                      {f}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {text("salary", "Salary / pay as advertised", {
              placeholder: "Leave blank if not stated",
            })}
            {creating || row.data?.is_manual ? (
              // Roles added by hand are dated by when an administrator added them (set by the database).
              <Field label="Posted date" htmlFor="job-posted_at">
                <p
                  id="job-posted_at"
                  className="flex h-9 items-center text-sm text-muted-foreground"
                >
                  {creating
                    ? "Today (the day you add it)"
                    : `${formatDate(row.data?.created_at)} (when it was added)`}
                </p>
              </Field>
            ) : (
              text("posted_at", "Posted date (from the job advert)", { type: "date" })
            )}
            {text("deadline", "Closing date", { type: "date" })}
            {choice("uk_eligibility", "Open to UK-based applicants", UK_ELIGIBILITY_LABELS)}
            {choice("sponsorship", "Visa sponsorship", SPONSORSHIP_LABELS)}
            <fieldset className="grid gap-3 rounded-xl border p-3 sm:col-span-2 sm:grid-cols-2">
              <legend className="px-1 text-sm font-semibold">
                Details read from the advert (shown to Fellows)
              </legend>
              <p className="-mt-1 text-xs text-muted-foreground sm:col-span-2">
                Filled in by discovery where the advert states them. Correct anything that is wrong;
                leave blank or &ldquo;not stated&rdquo; if the advert does not say.
              </p>
              <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                {detailText("pay_min", "Pay from", {
                  inputMode: "decimal",
                  placeholder: "e.g. 600",
                })}
                {detailText("pay_max", "Pay to", { inputMode: "decimal" })}
                {detailChoice("pay_period", "Per", { ...PAY_PERIOD_LABELS, unknown: "Not stated" })}
              </div>
              {detailChoice("employment_basis", "Basis", EMPLOYMENT_BASIS_LABELS)}
              {detailChoice("working_hours", "Hours", WORKING_HOURS_LABELS)}
              <div className="grid grid-cols-2 gap-2">
                {detailText("experience_min_years", "Experience from (years)", {
                  inputMode: "numeric",
                })}
                {detailText("experience_max_years", "to (years)", { inputMode: "numeric" })}
              </div>
              {detailText("pay_currency", "Pay currency", { maxLength: 3, placeholder: "GBP" })}
              {detailText("qualifications", "Required qualifications", {
                placeholder: "Comma-separated, e.g. PRINCE2, Bachelor's degree",
              })}
              {detailText("languages", "Languages required", {
                placeholder: "Comma-separated, e.g. Welsh",
              })}
            </fieldset>
            <div className="sm:col-span-2">
              <Field label="Eligibility notes (shown to Fellows)" htmlFor="job-eligibility_notes">
                <Textarea
                  id="job-eligibility_notes"
                  value={form.eligibility_notes}
                  onChange={(e) => set("eligibility_notes")(e.target.value)}
                  rows={2}
                />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field label="Description (shown to Fellows)" htmlFor="job-description">
                <Textarea
                  id="job-description"
                  value={form.description}
                  onChange={(e) => set("description")(e.target.value)}
                  rows={6}
                />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field label="Internal notes (admins only)" htmlFor="job-internal_notes">
                <Textarea
                  id="job-internal_notes"
                  value={form.internal_notes}
                  onChange={(e) => set("internal_notes")(e.target.value)}
                  rows={2}
                />
              </Field>
            </div>
          </div>
        )}

        {problem && (
          <p role="alert" className="rounded-lg bg-bubblegum/30 px-3 py-2 text-sm">
            {problem}
          </p>
        )}
        <DialogFooter>
          <Button variant="ghost" className="rounded-full" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            className="rounded-full bg-spring text-ink hover:bg-spring/80"
            disabled={save.isPending || loading}
            onClick={submit}
          >
            {save.isPending ? "Saving…" : creating ? "Add to Review" : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}
