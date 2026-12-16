import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ExternalLink, Plus, Search, Settings2 } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { RunStatusPill } from "@/components/app/discovery";
import { EmptyState, Pill } from "@/components/app/job-ui";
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
import {
  CONNECTOR_LABELS,
  EMPLOYER_CONNECTORS,
  employerSourcePayload,
  formatDateTime,
  parseConfig,
  sourceErrorHint,
  sourceStats,
  type SourceRunLite,
  type SourceStats,
} from "@/lib/admin";
import type { Json, SourceRow } from "@/lib/database.types";
import { errorMessage } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const STATS_DAYS = 30;
const EMPLOYER = new Set<string>(EMPLOYER_CONNECTORS.map((c) => c.value));

function useSources() {
  return useQuery({
    queryKey: ["admin", "sources"],
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("sources")
        .select("*")
        .order("enabled", { ascending: false })
        .order("name");
      if (error) throw error;
      return (data ?? []) as SourceRow[];
    },
  });
}

function useSourceStats() {
  return useQuery({
    queryKey: ["admin", "source-stats"],
    queryFn: async () => {
      const since = new Date(Date.now() - STATS_DAYS * 864e5).toISOString();
      const { data, error } = await getSupabase()
        .from("discovery_run_sources")
        .select("source_id, status, counts, error, created_at")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(2000);
      if (error) throw error;
      return sourceStats((data ?? []) as SourceRunLite[]);
    },
  });
}

/** All source writes go through admin_set_source_enabled / admin_upsert_source (admins only). */
function useSourceMutation<V>(fn: (v: V) => Promise<unknown>, success: (v: V) => string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (_d, v) => {
      toast.success(success(v));
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (err) => toast.error(errorMessage(err), { duration: 10000 }),
  });
}

async function setEnabled(v: { id: string; enabled: boolean; termsConfirmed: boolean }) {
  const { error } = await getSupabase().rpc("admin_set_source_enabled", {
    p_source_id: v.id,
    p_enabled: v.enabled,
    p_terms_confirmed: v.termsConfirmed,
  });
  if (error) throw error;
}

type PlatformResult = {
  changed: number;
  already: number;
  skipped: { key: string; name: string; reason: string }[];
};

async function setPlatformEnabled(v: {
  connector: string;
  label: string;
  enabled: boolean;
  termsConfirmed: boolean;
}) {
  const { data, error } = await getSupabase().rpc("admin_set_platform_enabled", {
    p_connector: v.connector,
    p_enabled: v.enabled,
    p_terms_confirmed: v.termsConfirmed,
  });
  if (error) throw error;
  return data as unknown as PlatformResult;
}

async function upsertSource(p_source: { [k: string]: Json }) {
  const { data, error } = await getSupabase().rpc("admin_upsert_source", { p_source });
  if (error) throw error;
  return data;
}

type Filter = "All" | "Enabled" | "Off" | "Needs attention" | "Job boards" | "Employer boards";
const FILTERS: Filter[] = [
  "All",
  "Enabled",
  "Off",
  "Needs attention",
  "Job boards",
  "Employer boards",
];

const needsAttention = (s: SourceRow) =>
  s.enabled && (s.last_run_status === "failed" || Boolean(s.last_error));

export function SourcesPanel() {
  const sources = useSources();
  const stats = useSourceStats();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [adding, setAdding] = useState(false);

  const all = useMemo(() => sources.data ?? [], [sources.data]);
  const connected = all.filter((s) => s.connector !== "catalogue" && s.connector !== "manual");
  const catalogue = all.filter((s) => s.connector === "catalogue");
  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    return connected.filter((s) => {
      if (term && !`${s.name} ${s.key} ${s.website ?? ""}`.toLowerCase().includes(term))
        return false;
      if (filter === "Enabled") return s.enabled;
      if (filter === "Off") return !s.enabled;
      if (filter === "Needs attention") return needsAttention(s);
      if (filter === "Job boards") return !EMPLOYER.has(s.connector);
      if (filter === "Employer boards") return EMPLOYER.has(s.connector);
      return true;
    });
  }, [connected, q, filter]);

  if (sources.isLoading) return <p className="text-sm text-muted-foreground">Loading sources…</p>;
  if (sources.isError)
    return <EmptyState title="Could not load sources" body={errorMessage(sources.error)} />;

  const enabled = connected.filter((s) => s.enabled).length;
  const failing = connected.filter(needsAttention).length;

  return (
    <>
      <div className="mb-4 rounded-xl bg-aqua/30 px-4 py-3 text-sm">
        Where discovery looks for roles. Every source starts switched off. Before switching one on,
        check its terms allow automated access and reuse, note any attribution it needs, and its
        rate limits.{" "}
        <strong>
          {enabled} enabled · {connected.length - enabled} off
          {failing > 0 ? ` · ${failing} need attention` : ""}
        </strong>
      </div>

      <PlatformSwitches sources={connected} />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter sources">
          {FILTERS.map((f) => (
            <Button
              key={f}
              size="sm"
              variant="outline"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                "h-8 rounded-full",
                filter === f && "border-ink bg-aqua text-ink hover:bg-aqua/80",
              )}
            >
              {f}
            </Button>
          ))}
        </div>
        <div className="flex gap-2">
          <div className="relative flex-1 lg:w-64">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search sources…"
              aria-label="Search sources"
              className="h-9 rounded-full pl-9"
            />
          </div>
          <Button
            className="h-9 rounded-full bg-spring text-ink hover:bg-spring/80"
            onClick={() => setAdding(true)}
          >
            <Plus className="size-4" />
            Add Employer Board
          </Button>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState title="No sources match" body="Try a different search or filter." />
      ) : (
        <ul className="space-y-3">
          {visible.map((s) => (
            <SourceCard
              key={s.id}
              source={s}
              stats={stats.data?.get(s.id)}
              statsLoading={stats.isLoading}
            />
          ))}
        </ul>
      )}

      <section aria-labelledby="catalogue-heading" className="mt-10">
        <h2 id="catalogue-heading" className="font-display text-lg font-semibold">
          Trusted-source catalogue ({catalogue.length})
        </h2>
        <p className="mt-1 mb-3 text-sm text-muted-foreground">
          Sources from the requirements with no permitted automated feed yet. Monitor them by hand
          (for example job-alert emails) and use Add Opportunity for good roles you find.
        </p>
        <div className="overflow-x-auto rounded-2xl border bg-card shadow-card">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">
                  Source
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  Method
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  Next step
                </th>
              </tr>
            </thead>
            <tbody>
              {catalogue.map((s) => (
                <tr key={s.id} className="border-t align-top">
                  <td className="px-4 py-2 font-medium">
                    {s.website ? (
                      <a
                        href={s.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
                      >
                        {s.name} <ExternalLink className="size-3" />
                      </a>
                    ) : (
                      s.name
                    )}
                  </td>
                  <td className="px-4 py-2 text-muted-foreground">{s.catalogue_method}</td>
                  <td className="px-4 py-2">{s.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <AddEmployerDialog open={adding} onOpenChange={setAdding} />
    </>
  );
}

function SourceCard({
  source: s,
  stats,
  statsLoading,
}: {
  source: SourceRow;
  stats: SourceStats | undefined;
  statsLoading: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);
  const toggle = useSourceMutation(setEnabled, (v) =>
    v.enabled ? `${s.name} enabled. It will be included in the next run.` : `${s.name} disabled.`,
  );
  const attention = needsAttention(s);

  const onToggle = (next: boolean) => {
    if (next && s.terms_status !== "permitted") setConfirming(true);
    else toggle.mutate({ id: s.id, enabled: next, termsConfirmed: false });
  };

  return (
    <li
      className={cn(
        "rounded-2xl border bg-card p-4 shadow-card",
        attention && "border-bubblegum ring-1 ring-bubblegum/60",
      )}
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display font-semibold">{s.name}</h3>
            <Pill className={s.enabled ? "bg-spring text-ink" : "bg-muted text-muted-foreground"}>
              {s.enabled ? "Enabled" : "Off"}
            </Pill>
            <Pill
              className={cn(
                "text-ink",
                s.terms_status === "permitted"
                  ? "bg-spring/60"
                  : s.terms_status === "restricted"
                    ? "bg-bubblegum/70"
                    : "bg-sunshine/70",
              )}
            >
              Terms {s.terms_status}
            </Pill>
            <span className="text-xs text-muted-foreground">
              {CONNECTOR_LABELS[s.connector] ?? s.connector}
            </span>
          </div>
          {s.notes && <p className="text-sm text-muted-foreground">{s.notes}</p>}
          {s.requires_secrets.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Needs API keys set by your technical contact: {s.requires_secrets.join(", ")}
            </p>
          )}
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {s.last_run_status ? (
              <>
                Last run <RunStatusPill status={s.last_run_status} />
                {formatDateTime(s.last_run_at)}
              </>
            ) : (
              "Not run yet"
            )}
            {s.terms_checked_at && (
              <span>· Terms checked {formatDateTime(s.terms_checked_at)}</span>
            )}
          </p>
          <StatsLine stats={stats} loading={statsLoading} />
          {s.last_error && (
            <p className="flex items-start gap-1.5 rounded-lg bg-bubblegum/25 px-3 py-2 text-xs">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <span>
                {sourceErrorHint(s.last_error) && (
                  <strong className="block">{sourceErrorHint(s.last_error)}</strong>
                )}
                <span className="text-muted-foreground">
                  Last error: {s.last_error.slice(0, 400)}
                </span>
              </span>
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {s.website && (
            <a
              href={s.website}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs underline-offset-4 hover:underline"
            >
              Website
            </a>
          )}
          <Button
            size="sm"
            variant="outline"
            className="rounded-full"
            onClick={() => setEditing(true)}
          >
            <Settings2 className="size-4" />
            Settings
          </Button>
          <label className="flex items-center gap-2 text-sm font-medium">
            <Switch
              checked={s.enabled}
              disabled={toggle.isPending}
              onCheckedChange={onToggle}
              aria-label={`${s.enabled ? "Disable" : "Enable"} ${s.name}`}
            />
            {s.enabled ? "On" : "Off"}
          </label>
        </div>
      </div>

      <TermsDialog
        source={s}
        open={confirming}
        onOpenChange={setConfirming}
        pending={toggle.isPending}
        onConfirm={() =>
          toggle.mutate(
            { id: s.id, enabled: true, termsConfirmed: true },
            { onSuccess: () => setConfirming(false) },
          )
        }
      />
      {editing && <SourceSettingsDialog source={s} onOpenChange={setEditing} />}
    </li>
  );
}

/** Switch every board of one employer platform on or off (admin_set_platform_enabled). */
function PlatformSwitches({ sources }: { sources: SourceRow[] }) {
  const [confirm, setConfirm] = useState<{ connector: string; label: string; on: boolean } | null>(
    null,
  );
  const queryClient = useQueryClient();
  const run = useMutation({
    mutationFn: setPlatformEnabled,
    onSuccess: (r, v) => {
      const skipped = r.skipped.length;
      toast.success(
        v.enabled
          ? `${v.label}: ${r.changed} board${r.changed === 1 ? "" : "s"} switched on` +
              (r.already ? `, ${r.already} already on` : "") +
              (skipped ? `. ${skipped} skipped: ${r.skipped.map((x) => x.name).join(", ")}` : ".")
          : `${v.label}: ${r.changed} board${r.changed === 1 ? "" : "s"} switched off.`,
        { duration: skipped ? 15000 : 6000 },
      );
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      setConfirm(null);
    },
    onError: (err) => toast.error(errorMessage(err), { duration: 10000 }),
  });

  const platforms = EMPLOYER_CONNECTORS.map((c) => {
    const boards = sources.filter((s) => s.connector === c.value);
    return {
      ...c,
      total: boards.length,
      on: boards.filter((s) => s.enabled).length,
      restricted: boards.filter((s) => !s.enabled && s.terms_status === "restricted").length,
    };
  }).filter((p) => p.total > 0);
  if (platforms.length === 0) return null;
  const current = confirm && platforms.find((p) => p.value === confirm.connector);

  return (
    <section aria-labelledby="platforms-heading" className="mb-6">
      <h2 id="platforms-heading" className="mb-2 font-display text-lg font-semibold">
        Platforms
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {platforms.map((p) => (
          <li key={p.value} className="rounded-2xl border bg-card p-4 shadow-card">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-display font-semibold">{p.label}</h3>
              <span className="text-sm text-muted-foreground">
                <strong className="text-ink">{p.on}</strong> of {p.total} on
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                className="rounded-full bg-spring text-ink hover:bg-spring/80"
                disabled={p.on === p.total || run.isPending}
                onClick={() => setConfirm({ connector: p.value, label: p.label, on: true })}
              >
                Switch all on
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="rounded-full"
                disabled={p.on === 0 || run.isPending}
                onClick={() => setConfirm({ connector: p.value, label: p.label, on: false })}
              >
                Switch all off
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {confirm && current && (
        <PlatformDialog
          label={confirm.label}
          on={confirm.on}
          count={confirm.on ? current.total - current.on : current.on}
          restricted={current.restricted}
          pending={run.isPending}
          onOpenChange={(o) => !o && setConfirm(null)}
          onConfirm={() =>
            run.mutate({
              connector: confirm.connector,
              label: confirm.label,
              enabled: confirm.on,
              termsConfirmed: confirm.on,
            })
          }
        />
      )}
    </section>
  );
}

function PlatformDialog({
  label,
  on,
  count,
  restricted,
  pending,
  onOpenChange,
  onConfirm,
}: {
  label: string;
  on: boolean;
  count: number;
  restricted: number;
  pending: boolean;
  onOpenChange: (o: boolean) => void;
  onConfirm: () => void;
}) {
  const [checked, setChecked] = useState(false);
  const boards = `${count} ${label} board${count === 1 ? "" : "s"}`;
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display">
            {on ? `Switch on ${boards}?` : `Switch off ${boards}?`}
          </DialogTitle>
          <DialogDescription>
            {on
              ? `Discovery will read every ${label} board in the list from its next run. Your confirmation is recorded as the terms check on each board switched on.`
              : `Discovery will stop reading these boards. Their roles already on the board stay, and their terms checks are kept.`}
          </DialogDescription>
        </DialogHeader>
        {on && (
          <>
            {restricted > 0 && (
              <p className="rounded-lg bg-sunshine/50 px-3 py-2 text-sm">
                {restricted} board{restricted === 1 ? " is" : "s are"} marked restricted and will
                stay off.
              </p>
            )}
            <label className="flex items-start gap-2 text-sm">
              <Checkbox
                checked={checked}
                onCheckedChange={(v) => setChecked(v === true)}
                className="mt-0.5"
              />
              I have checked {label}&apos;s terms, access rules, attribution requirements and rate
              limits, and they apply to every {label} board listed here.
            </label>
          </>
        )}
        <DialogFooter>
          <Button variant="ghost" className="rounded-full" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            className={cn("rounded-full", on && "bg-spring text-ink hover:bg-spring/80")}
            variant={on ? "default" : "outline"}
            disabled={(on && !checked) || pending}
            onClick={onConfirm}
          >
            {pending ? "Working…" : on ? "Switch all on" : "Switch all off"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StatsLine({ stats, loading }: { stats: SourceStats | undefined; loading: boolean }) {
  if (loading) return null;
  if (!stats)
    return <p className="text-xs text-muted-foreground">No runs in the last {STATS_DAYS} days.</p>;
  return (
    <p className="text-xs">
      Last {STATS_DAYS} days: {stats.runs} run{stats.runs === 1 ? "" : "s"}
      {stats.failures > 0 && <strong> ({stats.failures} failed)</strong>} · {stats.fetched} fetched
      · {stats.matched} matched · <strong>{stats.added} new</strong>
    </p>
  );
}

function TermsDialog({
  source,
  open,
  onOpenChange,
  onConfirm,
  pending,
}: {
  source: SourceRow;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onConfirm: () => void;
  pending: boolean;
}) {
  const [checked, setChecked] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display">Enable {source.name}?</DialogTitle>
          <DialogDescription>
            Discovery will start reading this source on its next run. Only enable it if its terms
            allow automated access and reuse of its listings.
          </DialogDescription>
        </DialogHeader>
        {source.notes && <p className="rounded-lg bg-muted px-3 py-2 text-sm">{source.notes}</p>}
        <label className="flex items-start gap-2 text-sm">
          <Checkbox
            checked={checked}
            onCheckedChange={(v) => setChecked(v === true)}
            className="mt-0.5"
          />
          I have checked this source&apos;s terms, access rules, attribution requirements and rate
          limits.
        </label>
        <DialogFooter>
          <Button variant="ghost" className="rounded-full" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            className="rounded-full bg-spring text-ink hover:bg-spring/80"
            disabled={!checked || pending}
            onClick={onConfirm}
          >
            {pending ? "Enabling…" : "Enable source"}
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

function SourceSettingsDialog({
  source: s,
  onOpenChange,
}: {
  source: SourceRow;
  onOpenChange: (o: boolean) => void;
}) {
  const [form, setForm] = useState({
    name: s.name,
    terms_status: s.terms_status as string,
    attribution: s.attribution ?? "",
    website: s.website ?? "",
    config: JSON.stringify(s.config ?? {}, null, 2),
    notes: s.notes ?? "",
  });
  const [problem, setProblem] = useState<string | null>(null);
  const save = useSourceMutation(
    (v: { [k: string]: Json }) => upsertSource(v),
    () => `${s.name} saved.`,
  );
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const id = (k: string) => `src-${s.id}-${k}`;

  const submit = () => {
    let config: Record<string, Json>;
    try {
      config = parseConfig(form.config);
    } catch (e) {
      setProblem((e as Error).message);
      return;
    }
    setProblem(null);
    save.mutate(
      {
        id: s.id,
        name: form.name,
        terms_status: form.terms_status,
        attribution: form.attribution,
        website: form.website,
        notes: form.notes,
        config,
      },
      { onSuccess: () => onOpenChange(false) },
    );
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-display">{s.name} settings</DialogTitle>
          <DialogDescription>
            {CONNECTOR_LABELS[s.connector] ?? s.connector} · key <code>{s.key}</code>. Changes apply
            from the next discovery run.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" htmlFor={id("name")}>
            <Input
              id={id("name")}
              value={form.name}
              onChange={(e) => set("name")(e.target.value)}
            />
          </Field>
          <Field label="Terms status" htmlFor={id("terms")}>
            <Select value={form.terms_status} onValueChange={set("terms_status")}>
              <SelectTrigger id={id("terms")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unverified">Unverified</SelectItem>
                <SelectItem value="permitted">Permitted (checked)</SelectItem>
                <SelectItem value="restricted">Restricted (do not use)</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Attribution shown to Fellows" htmlFor={id("attr")}>
            <Input
              id={id("attr")}
              value={form.attribution}
              onChange={(e) => set("attribution")(e.target.value)}
            />
          </Field>
          <Field label="Website" htmlFor={id("web")}>
            <Input
              id={id("web")}
              value={form.website}
              onChange={(e) => set("website")(e.target.value)}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Connector settings (JSON)" htmlFor={id("config")}>
              <Textarea
                id={id("config")}
                value={form.config}
                onChange={(e) => set("config")(e.target.value)}
                className="min-h-28 font-mono text-xs"
              />
            </Field>
            <p className="mt-1 text-xs text-muted-foreground">
              For employer boards this holds the board name, e.g.{" "}
              <code>{'{"board_token": "monzo"}'}</code>. Most job boards need nothing here.
            </p>
          </div>
          <div className="sm:col-span-2">
            <Field label="Notes (terms checked, limits, contacts)" htmlFor={id("notes")}>
              <Textarea
                id={id("notes")}
                value={form.notes}
                onChange={(e) => set("notes")(e.target.value)}
                rows={3}
              />
            </Field>
          </div>
        </div>
        {form.terms_status !== "permitted" && s.enabled && (
          <p className="rounded-lg bg-sunshine/50 px-3 py-2 text-sm">
            Saving with terms not marked permitted will switch this source off.
          </p>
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
            disabled={save.isPending}
            onClick={submit}
          >
            {save.isPending ? "Saving…" : "Save settings"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddEmployerDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const blank = { name: "", connector: "", identifier: "", website: "", notes: "" };
  const [form, setForm] = useState(blank);
  const [problem, setProblem] = useState<string | null>(null);
  const add = useSourceMutation(
    (v: { [k: string]: Json }) => upsertSource(v),
    (v) => `Added ${String(v["name"])}. Check its terms, then switch it on.`,
  );
  const set = (k: keyof typeof blank) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const platform = EMPLOYER_CONNECTORS.find((c) => c.value === form.connector);

  const submit = () => {
    try {
      const payload = employerSourcePayload(form);
      setProblem(null);
      add.mutate(payload, {
        onSuccess: () => {
          setForm(blank);
          onOpenChange(false);
        },
      });
    } catch (e) {
      setProblem((e as Error).message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display">Add an employer job board</DialogTitle>
          <DialogDescription>
            Many employers publish vacancies on Greenhouse, Lever, Ashby or SmartRecruiters. Open
            one of their job adverts and paste its link. New boards start switched off.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Employer name" htmlFor="emp-name">
            <Input
              id="emp-name"
              value={form.name}
              onChange={(e) => set("name")(e.target.value)}
              placeholder="e.g. Monzo"
            />
          </Field>
          <Field label="Job board platform" htmlFor="emp-platform">
            <Select value={form.connector} onValueChange={set("connector")}>
              <SelectTrigger id="emp-platform">
                <SelectValue placeholder="Choose…" />
              </SelectTrigger>
              <SelectContent>
                {EMPLOYER_CONNECTORS.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Board name or advert link" htmlFor="emp-id">
            <Input
              id="emp-id"
              value={form.identifier}
              onChange={(e) => set("identifier")(e.target.value)}
              placeholder={platform ? platform.example : "e.g. https://jobs.lever.co/acme"}
            />
          </Field>
          <Field label="Careers page (optional)" htmlFor="emp-web">
            <Input
              id="emp-web"
              type="url"
              value={form.website}
              onChange={(e) => set("website")(e.target.value)}
            />
          </Field>
          <Field label="Notes (optional)" htmlFor="emp-notes">
            <Textarea
              id="emp-notes"
              value={form.notes}
              onChange={(e) => set("notes")(e.target.value)}
              rows={2}
            />
          </Field>
        </div>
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
            disabled={add.isPending}
            onClick={submit}
          >
            {add.isPending ? "Adding…" : "Add board"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
