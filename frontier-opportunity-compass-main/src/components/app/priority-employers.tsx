import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { EmptyState, Pill } from "@/components/app/job-ui";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/admin";
import type { Json, PriorityCoverageRow, PriorityEmployerRow } from "@/lib/database.types";
import { errorMessage } from "@/lib/errors";
import {
  ALERT_LABELS,
  DIRECT_LABELS,
  INTEGRATION_LABELS,
  METHOD_LABELS,
  PROVIDER_STATUS_LABELS,
  coverageOf,
  employerPayload,
  providerResults,
  type EmployerForm,
} from "@/lib/priority-employers";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

export type PriorityEmployer = PriorityEmployerRow & {
  direct_source: { key: string; name: string; enabled: boolean } | null;
};

const KEY = ["admin", "priority-employers"] as const;

async function fetchEmployers(): Promise<PriorityEmployer[]> {
  const { data, error } = await getSupabase()
    .from("priority_employers")
    .select("*, direct_source:sources(key, name, enabled)")
    .order("name");
  if (error) throw error;
  return (data ?? []) as unknown as PriorityEmployer[];
}

async function fetchCoverage(): Promise<Map<string, PriorityCoverageRow>> {
  const { data, error } = await getSupabase().rpc("admin_priority_coverage");
  if (error) throw error;
  return new Map(((data ?? []) as PriorityCoverageRow[]).map((r) => [r.employer_id, r]));
}

const STATUS_STYLE: Partial<Record<string, string>> = {
  operational: "bg-spring text-ink",
  no_results: "bg-aqua/60 text-ink",
  untested: "bg-muted text-ink",
  not_configured: "bg-muted text-muted-foreground",
  budget_limited: "bg-sunshine text-ink",
  failing: "bg-destructive/15 text-destructive",
};

export function PriorityEmployersPanel() {
  const qc = useQueryClient();
  const employers = useQuery({ queryKey: KEY, queryFn: fetchEmployers });
  const coverage = useQuery({ queryKey: ["admin", "priority-coverage"], queryFn: fetchCoverage });
  const [editing, setEditing] = useState<PriorityEmployer | "new" | null>(null);
  const [deleting, setDeleting] = useState<PriorityEmployer | null>(null);

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await getSupabase().rpc("admin_delete_priority_employer", {
        p_id: id,
      });
      if (error) throw error;
      return data as { name: string; untagged_jobs: number };
    },
    onSuccess: (r) => {
      toast.success(
        `${r.name} removed from priority employers.` +
          (r.untagged_jobs > 0
            ? ` Its ${r.untagged_jobs} role${r.untagged_jobs === 1 ? "" : "s"} stay${r.untagged_jobs === 1 ? "s" : ""}, without the badge.`
            : ""),
      );
      setDeleting(null);
      void qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const toggle = useMutation({
    mutationFn: async ({ id, enabled }: { id: string; enabled: boolean }) => {
      const { error } = await getSupabase().rpc("admin_set_priority_employer_enabled", {
        p_id: id,
        p_enabled: enabled,
      });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      toast.success(
        v.enabled
          ? "Switched on: searched from the next discovery run."
          : "Switched off: no longer searched or badged.",
      );
      void qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const list = useMemo(() => employers.data ?? [], [employers.data]);
  const summary = useMemo(() => {
    const c = { direct: 0, aggregator: 0, manual: 0, permission: 0 };
    for (const e of list) {
      if (!e.enabled) continue;
      const cov = coverageOf(e);
      if (cov.direct) c.direct++;
      if (cov.aggregator) c.aggregator++;
      if (cov.manual) c.manual++;
      if (cov.permission) c.permission++;
    }
    return c;
  }, [list]);

  if (employers.isError)
    return (
      <EmptyState
        title="Could not load priority employers"
        body={errorMessage(employers.error)}
        action={
          <Button className="rounded-full" onClick={() => employers.refetch()}>
            Try again
          </Button>
        }
      />
    );
  if (employers.isLoading)
    return <p className="text-sm text-muted-foreground">Loading priority employers…</p>;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-3xl">
          <h2 className="font-display text-xl font-semibold">Priority employers</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Employers the client asked us to watch. Each discovery run searches Adzuna by company
            (and Reed when a Reed key is set), keeps only adverts whose company is one of the
            employer&apos;s names, and sends them through the usual rules into Review with a
            Priority Employer badge. Where no permitted feed exists, set up a careers alert and add
            roles by hand.
          </p>
        </div>
        <Button className="shrink-0 rounded-full" onClick={() => setEditing("new")}>
          <Plus className="size-4" />
          Add Employer
        </Button>
      </div>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(
          [
            ["Direct integration available", summary.direct],
            ["Aggregator search available", summary.aggregator],
            ["Manual monitoring required", summary.manual],
            ["Partnership or permission required", summary.permission],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded-2xl border bg-card px-4 py-3 shadow-card">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="mt-1 text-2xl font-semibold">{v}</dd>
          </div>
        ))}
      </dl>

      {list.length === 0 ? (
        <EmptyState
          title="No priority employers yet"
          body="Add the employers the client wants watched."
          action={
            <Button className="rounded-full" onClick={() => setEditing("new")}>
              Add Employer
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2" aria-label="Priority employers">
          {list.map((e) => (
            <EmployerCard
              key={e.id}
              employer={e}
              coverage={coverage.data?.get(e.id)}
              onEdit={() => setEditing(e)}
              onDelete={() => setDeleting(e)}
              onToggle={(enabled) => toggle.mutate({ id: e.id, enabled })}
              toggling={toggle.isPending && toggle.variables?.id === e.id}
            />
          ))}
        </ul>
      )}

      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">
              Remove {deleting?.name} from priority employers?
            </AlertDialogTitle>
            <AlertDialogDescription>
              It will no longer be searched or badged, and its search history here is deleted. Roles
              already found stay in Review and on the board; they just lose the Priority Employer
              badge. To pause it instead, use its On/Off switch. You can add it again later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-full bg-destructive text-white hover:bg-destructive/90"
              disabled={remove.isPending}
              onClick={(ev) => {
                ev.preventDefault();
                if (deleting) remove.mutate(deleting.id);
              }}
            >
              {remove.isPending ? "Removing…" : "Remove Employer"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {editing && (
        <EmployerDialog
          employer={editing === "new" ? null : editing}
          onOpenChange={(o) => !o && setEditing(null)}
        />
      )}
    </div>
  );
}

function EmployerCard({
  employer: e,
  coverage,
  onEdit,
  onDelete,
  onToggle,
  toggling,
}: {
  employer: PriorityEmployer;
  coverage: PriorityCoverageRow | undefined;
  onEdit: () => void;
  onDelete: () => void;
  onToggle: (enabled: boolean) => void;
  toggling: boolean;
}) {
  const cov = coverageOf(e);
  const results = providerResults(e);
  const switchId = `priority-${e.id}`;
  return (
    <li
      className={cn(
        "flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-card sm:p-5",
        !e.enabled && "opacity-70",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Star className="size-4 fill-sunshine text-ink" aria-hidden />
            <h3 className="font-semibold">{e.name}</h3>
            <Pill className={STATUS_STYLE[e.integration_status] ?? "bg-muted text-ink"}>
              {INTEGRATION_LABELS[e.integration_status] ?? e.integration_status}
            </Pill>
          </div>
          {e.aliases.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">Also: {e.aliases.join(", ")}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <label htmlFor={switchId} className="text-xs text-muted-foreground">
            {e.enabled ? "On" : "Off"}
          </label>
          <Switch
            id={switchId}
            checked={e.enabled}
            disabled={toggling}
            onCheckedChange={onToggle}
            aria-label={`Watch ${e.name}`}
          />
          <Button
            size="icon"
            variant="ghost"
            className="size-8 rounded-full"
            onClick={onEdit}
            aria-label={`Edit ${e.name}`}
          >
            <Pencil className="size-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="size-8 rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={onDelete}
            aria-label={`Remove ${e.name} from priority employers`}
            title="Remove from priority employers"
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {cov.direct && <Pill className="bg-spring/60 text-ink">Direct integration</Pill>}
        {cov.aggregator && <Pill className="bg-aqua/60 text-ink">Aggregator search</Pill>}
        {cov.manual && <Pill className="bg-muted text-ink">Manual monitoring</Pill>}
        {cov.permission && (
          <Pill className="bg-sunshine/70 text-ink">Partnership or permission required</Pill>
        )}
      </div>

      <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
        <Fact term="Discovery methods">
          {e.methods.map((m) => METHOD_LABELS[m] ?? m).join(", ") || "None"}
        </Fact>
        <Fact term="Direct feed">
          {DIRECT_LABELS[e.direct_status] ?? e.direct_status}
          {e.direct_source &&
            ` (${e.direct_source.name}, ${e.direct_source.enabled ? "on" : "off in Sources"})`}
        </Fact>
        <Fact term="Careers alert">{ALERT_LABELS[e.alert_status] ?? e.alert_status}</Fact>
        <Fact term="Last checked">
          {e.last_checked_at ? formatDateTime(e.last_checked_at) : "Not searched yet"}
        </Fact>
        <Fact term="Last successful search">
          {e.last_success_at ? formatDateTime(e.last_success_at) : "None yet"}
        </Fact>
        <Fact term="Last search result">
          {results.length === 0
            ? "No search yet"
            : results.map((r) => (
                <span key={r.provider} className="block">
                  {r.label}: {PROVIDER_STATUS_LABELS[r.status] ?? r.status}
                  {r.status === "ok" &&
                    ` · ${r.found} advert${r.found === 1 ? "" : "s"} from ${e.name}, ${r.matched} met the rules`}
                  {r.mismatched > 0 && ` · ${r.mismatched} from other companies ignored`}
                </span>
              ))}
        </Fact>
        <Fact term="Opportunities retrieved">
          {coverage && coverage.total > 0 ? (
            <>
              {coverage.total} in total · {coverage.pending} waiting for review ·{" "}
              {coverage.published} live
            </>
          ) : (
            "None yet"
          )}
        </Fact>
        {e.careers_url && (
          <Fact term="Careers site">
            <a
              href={e.careers_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded underline underline-offset-4 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Open careers site
              <ExternalLink className="size-3" aria-hidden />
            </a>
          </Fact>
        )}
      </dl>
      {e.notes && (
        <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">{e.notes}</p>
      )}
    </li>
  );
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

function EmployerDialog({
  employer,
  onOpenChange,
}: {
  employer: PriorityEmployer | null;
  onOpenChange: (open: boolean) => void;
}) {
  const qc = useQueryClient();
  const [form, setForm] = useState<EmployerForm>(() => ({
    id: employer?.id,
    name: employer?.name ?? "",
    aliases: (employer?.aliases ?? []).join("\n"),
    careers_url: employer?.careers_url ?? "",
    methods: employer?.methods ?? ["careers_alert", "manual"],
    adzuna_company: employer?.adzuna_company ?? "",
    reed_keywords: employer?.reed_keywords ?? "",
    direct_status: employer?.direct_status ?? "unknown",
    direct_source_key: employer?.direct_source?.key ?? "",
    alert_status: employer?.alert_status ?? "required",
    notes: employer?.notes ?? "",
  }));
  const set = <K extends keyof EmployerForm>(k: K, v: EmployerForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  const toggleMethod = (m: string, on: boolean) =>
    set("methods", on ? [...form.methods, m] : form.methods.filter((x) => x !== m));

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await getSupabase().rpc("admin_upsert_priority_employer", {
        p_employer: employerPayload(form) as unknown as Json,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(
        employer
          ? `${form.name.trim()} saved. Changes apply from the next discovery run.`
          : `${form.name.trim()} added. It will be searched from the next discovery run.`,
      );
      void qc.invalidateQueries({ queryKey: ["admin"] });
      onOpenChange(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const needsAdzuna = form.methods.includes("adzuna") && !form.adzuna_company.trim();
  const id = (k: string) => `pe-${k}`;

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-display">
            {employer ? `Edit ${employer.name}` : "Add a priority employer"}
          </DialogTitle>
          <DialogDescription>
            Roles are matched on the advert&apos;s company name, never on words in the description.
            List every name the employer advertises under.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            save.mutate();
          }}
        >
          <Field label="Employer name" htmlFor={id("name")}>
            <Input
              id={id("name")}
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              required
              maxLength={120}
            />
          </Field>
          <Field
            label="Other company names"
            htmlFor={id("aliases")}
            hint="One per line, for example Deloitte UK. Legal endings such as Ltd, LLP and plc are ignored."
          >
            <Textarea
              id={id("aliases")}
              rows={3}
              value={form.aliases}
              onChange={(e) => set("aliases", e.target.value)}
            />
          </Field>
          <Field label="Official careers site" htmlFor={id("url")}>
            <Input
              id={id("url")}
              type="url"
              placeholder="https://"
              value={form.careers_url}
              onChange={(e) => set("careers_url", e.target.value)}
            />
          </Field>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Discovery methods</legend>
            {Object.entries(METHOD_LABELS).map(([m, text]) => (
              <label key={m} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={form.methods.includes(m)}
                  onCheckedChange={(v) => toggleMethod(m, v === true)}
                />
                {text}
              </label>
            ))}
          </fieldset>

          {form.methods.includes("adzuna") && (
            <Field
              label="Company name on Adzuna"
              htmlFor={id("adzuna")}
              hint="Exactly as Adzuna lists it, for example NatWest. Adzuna rejects names it does not know, and the run reports it."
            >
              <Input
                id={id("adzuna")}
                value={form.adzuna_company}
                onChange={(e) => set("adzuna_company", e.target.value)}
                aria-invalid={needsAdzuna}
              />
            </Field>
          )}
          {form.methods.includes("reed") && (
            <Field
              label="Reed search words"
              htmlFor={id("reed")}
              hint="Reed has no company filter: this is searched, then only adverts from the employer's names are kept. Needs a Reed API key."
            >
              <Input
                id={id("reed")}
                placeholder={form.name}
                value={form.reed_keywords}
                onChange={(e) => set("reed_keywords", e.target.value)}
              />
            </Field>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Direct feed" htmlFor={id("direct")}>
              <Select
                value={form.direct_status}
                onValueChange={(v) => set("direct_status", v as EmployerForm["direct_status"])}
              >
                <SelectTrigger id={id("direct")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(DIRECT_LABELS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Careers alert" htmlFor={id("alert")}>
              <Select
                value={form.alert_status}
                onValueChange={(v) => set("alert_status", v as EmployerForm["alert_status"])}
              >
                <SelectTrigger id={id("alert")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(ALERT_LABELS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          {form.direct_status === "available" && (
            <Field
              label="Employer board in Sources (key)"
              htmlFor={id("source")}
              hint="Optional: the key of this employer's board in the Sources tab, for example smartrecruiters-visa. Its terms are confirmed there, not here."
            >
              <Input
                id={id("source")}
                value={form.direct_source_key}
                onChange={(e) => set("direct_source_key", e.target.value)}
              />
            </Field>
          )}
          <Field label="Notes" htmlFor={id("notes")}>
            <Textarea
              id={id("notes")}
              rows={3}
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
            />
          </Field>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              className="rounded-full"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="rounded-full"
              disabled={save.isPending || !form.name.trim() || needsAdzuna}
            >
              {save.isPending ? "Saving…" : employer ? "Save Changes" : "Add Employer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
