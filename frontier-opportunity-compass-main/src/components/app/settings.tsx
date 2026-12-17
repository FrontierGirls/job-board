import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { EmptyState, Pill } from "@/components/app/job-ui";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  AGREED_REGIONS,
  OPPORTUNITY_TYPE_OPTIONS,
  REGION_OPTIONS,
  SETTING_LABELS,
  SETTING_RANGES,
  checkNumberSetting,
  toList,
} from "@/lib/admin";
import type { Json, RoleFamilyRow, SettingRow } from "@/lib/database.types";
import { CONTACT_KEY, useContactInfo } from "@/lib/contact";
import { errorMessage } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const RULE_ORDER = [
  "freshness_days",
  "deadline_buffer_days",
  "link_check_enabled",
  "link_recheck_days",
  "missing_runs_before_expiry",
  "max_jobs_per_source",
  "adzuna_calls_per_run",
  "adzuna_calls_per_day",
  "adzuna_calls_per_week",
  "adzuna_calls_per_month",
];

function useSettings() {
  return useQuery({
    queryKey: ["admin", "settings"],
    queryFn: async () => {
      const { data, error } = await getSupabase().from("app_settings").select("*").order("key");
      if (error) throw error;
      return new Map(((data ?? []) as SettingRow[]).map((s) => [s.key, s]));
    },
  });
}

function useFamilies() {
  return useQuery({
    queryKey: ["admin", "role-families", "all"],
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from("role_families")
        .select("*")
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return (data ?? []) as RoleFamilyRow[];
    },
  });
}

/** admin_update_setting validates every key and range again in the database. */
function useSaveSetting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: { key: string; value: Json }) => {
      const { error } = await getSupabase().rpc("admin_update_setting", {
        p_key: v.key,
        p_value: v.value,
      });
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      toast.success(
        `${SETTING_LABELS[v.key] ?? v.key} saved. Applies from the next discovery run.`,
      );
      queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
    },
    onError: (err) => toast.error(errorMessage(err), { duration: 10000 }),
  });
}

function Section({
  id,
  title,
  body,
  children,
}: {
  id: string;
  title: string;
  body?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="mb-10">
      <h2 id={id} className="font-display text-lg font-semibold">
        {title}
      </h2>
      {body ? (
        <p className="mt-1 mb-3 text-sm text-muted-foreground">{body}</p>
      ) : (
        <div className="mb-3" />
      )}
      {children}
    </section>
  );
}

function ContactSetting() {
  const queryClient = useQueryClient();
  const contact = useContactInfo();
  const [email, setEmail] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const currentEmail = email ?? contact.data?.email ?? "";
  const currentName = name ?? contact.data?.name ?? "";
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await getSupabase().rpc("admin_set_contact_info", {
        p_email: currentEmail,
        p_name: currentName || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(currentEmail ? "Contact details saved" : "Contact details removed");
      setEmail(null);
      setName(null);
      queryClient.invalidateQueries({ queryKey: CONTACT_KEY });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const dirty = email !== null || name !== null;
  return (
    <form
      className="grid gap-3 rounded-2xl border bg-card p-4 shadow-card sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="space-y-1">
        <label htmlFor="contact-email" className="text-sm font-medium">
          Contact email
        </label>
        <Input
          id="contact-email"
          type="email"
          value={currentEmail}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="e.g. the programme team's inbox"
          autoComplete="off"
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="contact-name" className="text-sm font-medium">
          Shown as (optional)
        </label>
        <Input
          id="contact-name"
          value={currentName}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. The Frontier team"
          maxLength={100}
        />
      </div>
      <Button type="submit" className="rounded-full" disabled={!dirty || save.isPending}>
        {save.isPending ? "Saving…" : "Save"}
      </Button>
      {!contact.data && !contact.isLoading && (
        <p className="text-sm text-destructive sm:col-span-3">
          Not set yet: the Help and Privacy pages cannot show Fellows how to contact you.
        </p>
      )}
    </form>
  );
}

export function SettingsPanel() {
  const settings = useSettings();
  if (settings.isLoading) return <p className="text-sm text-muted-foreground">Loading settings…</p>;
  if (settings.isError)
    return <EmptyState title="Could not load settings" body={errorMessage(settings.error)} />;
  const map = settings.data ?? new Map<string, SettingRow>();

  return (
    <>
      <Section id="contact-heading" title="Help and privacy contact">
        <ContactSetting />
      </Section>

      <Section id="eligibility-heading" title="Eligibility">
        <div className="grid gap-4 lg:grid-cols-2">
          <ListSetting
            setting={map.get("target_regions")}
            options={REGION_OPTIONS}
            hint={(v) =>
              v.includes("uk_other")
                ? "Includes roles elsewhere in the UK, beyond the agreed London / North West / UK-remote criteria."
                : AGREED_REGIONS.every((r) => v.includes(r))
                  ? "Matches the agreed criteria."
                  : "Narrower than the agreed criteria."
            }
          />
          <ListSetting setting={map.get("opportunity_types")} options={OPPORTUNITY_TYPE_OPTIONS} />
        </div>
      </Section>

      <Section id="rules-heading" title="Freshness and checks">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {RULE_ORDER.map((k) => map.get(k))
            .filter((s): s is SettingRow => Boolean(s))
            .map((s) => (
              <RuleSetting key={s.key} setting={s} />
            ))}
        </div>
      </Section>

      <Section id="families-heading" title="Role categories and search keywords">
        <FamiliesEditor />
      </Section>
    </>
  );
}

function RuleSetting({ setting: s }: { setting: SettingRow }) {
  const save = useSaveSetting();
  const [value, setValue] = useState(String(s.value));
  const [problem, setProblem] = useState<string | null>(null);
  const id = `setting-${s.key}`;
  const range = SETTING_RANGES[s.key];
  const isBool = typeof s.value === "boolean";

  return (
    <div className="rounded-2xl border bg-card p-4 shadow-card">
      <label htmlFor={id} className="text-sm font-semibold">
        {SETTING_LABELS[s.key] ?? s.key}
      </label>
      {s.description && <p className="mt-1 text-xs text-muted-foreground">{s.description}</p>}
      <div className="mt-3 flex items-center gap-2">
        {isBool ? (
          <label className="flex items-center gap-2 text-sm">
            <Switch
              id={id}
              checked={s.value === true}
              disabled={save.isPending}
              onCheckedChange={(v) => save.mutate({ key: s.key, value: v })}
            />
            {s.value === true ? "On" : "Off"}
          </label>
        ) : (
          <>
            <Input
              id={id}
              type="number"
              inputMode="numeric"
              value={value}
              min={range?.[0]}
              max={range?.[1]}
              onChange={(e) => setValue(e.target.value)}
              className="w-28"
            />
            <Button
              size="sm"
              variant="outline"
              className="rounded-full"
              disabled={save.isPending || value === String(s.value)}
              onClick={() => {
                const bad = checkNumberSetting(s.key, value);
                setProblem(bad);
                if (!bad) save.mutate({ key: s.key, value: Number(value) });
              }}
            >
              Save
            </Button>
            {range && (
              <span className="text-xs text-muted-foreground">
                {range[0]}–{range[1]}
              </span>
            )}
          </>
        )}
      </div>
      {problem && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}

function ListSetting({
  setting,
  options,
  hint,
}: {
  setting: SettingRow | undefined;
  options: readonly { value: string; label: string }[];
  hint?: (value: string[]) => string;
}) {
  const save = useSaveSetting();
  const current = Array.isArray(setting?.value) ? (setting.value as string[]) : [];
  const [chosen, setChosen] = useState<string[]>(current);
  if (!setting)
    return (
      <p className="rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
        This setting is not in the database yet. Apply the latest migration.
      </p>
    );
  const changed = [...chosen].sort().join() !== [...current].sort().join();
  const toggle = (v: string, on: boolean) =>
    setChosen((c) => (on ? [...new Set([...c, v])] : c.filter((x) => x !== v)));

  return (
    <fieldset className="rounded-2xl border bg-card p-4 shadow-card">
      <legend className="sr-only">{SETTING_LABELS[setting.key]}</legend>
      <p className="text-sm font-semibold">{SETTING_LABELS[setting.key] ?? setting.key}</p>
      {setting.description && (
        <p className="mt-1 text-xs text-muted-foreground">{setting.description}</p>
      )}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <label key={o.value} className="flex items-start gap-2 text-sm">
            <Checkbox
              checked={chosen.includes(o.value)}
              onCheckedChange={(v) => toggle(o.value, v === true)}
              className="mt-0.5"
              aria-label={o.label}
            />
            {o.label}
          </label>
        ))}
      </div>
      {hint && chosen.length > 0 && (
        <p
          className={cn(
            "mt-3 rounded-lg px-3 py-2 text-xs",
            chosen.includes("uk_other") ? "bg-sunshine/50" : "bg-muted",
          )}
        >
          {hint(chosen)}
        </p>
      )}
      {chosen.length === 0 && (
        <p role="alert" className="mt-3 text-xs text-destructive">
          Choose at least one option.
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <Button
          size="sm"
          className="rounded-full bg-spring text-ink hover:bg-spring/80"
          disabled={!changed || chosen.length === 0 || save.isPending}
          onClick={() => save.mutate({ key: setting.key, value: chosen })}
        >
          {save.isPending ? "Saving…" : "Save"}
        </Button>
        {changed && (
          <Button
            size="sm"
            variant="ghost"
            className="rounded-full"
            onClick={() => setChosen(current)}
          >
            Undo changes
          </Button>
        )}
      </div>
    </fieldset>
  );
}

function FamiliesEditor() {
  const families = useFamilies();
  const [adding, setAdding] = useState(false);
  if (families.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (families.isError)
    return <EmptyState title="Could not load categories" body={errorMessage(families.error)} />;
  return (
    <div className="space-y-3">
      {(families.data ?? []).map((f) => (
        <FamilyCard key={f.id} family={f} />
      ))}
      {adding ? (
        <FamilyCard family={null} defaultOpen onDone={() => setAdding(false)} />
      ) : (
        <Button variant="outline" className="rounded-full" onClick={() => setAdding(true)}>
          <Plus className="size-4" />
          Add a Category
        </Button>
      )}
    </div>
  );
}

const LIST_FIELDS = [
  ["job_titles", "Agreed job titles", "Matched in job titles."],
  ["match_terms", "Extra title phrases to match", "Lower-case phrases; also matched in titles."],
  ["search_terms", "Search phrases sent to APIs", "Keep to a few per category."],
] as const;

/** Saves through admin_upsert_role_family, exactly as the web/ admin does. */
function FamilyCard({
  family: f,
  defaultOpen = false,
  onDone,
}: {
  family: RoleFamilyRow | null;
  defaultOpen?: boolean;
  onDone?: () => void;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(defaultOpen);
  const [form, setForm] = useState({
    name: f?.name ?? "",
    sort_order: String(f?.sort_order ?? 200),
    enabled: f?.enabled ?? true,
    job_titles: (f?.job_titles ?? []).join("\n"),
    match_terms: (f?.match_terms ?? []).join("\n"),
    search_terms: (f?.search_terms ?? []).join("\n"),
  });
  const [problem, setProblem] = useState<string | null>(null);
  const key = f?.id ?? "new";

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await getSupabase().rpc("admin_upsert_role_family", {
        p_family: {
          id: f?.id ?? null,
          name: form.name.trim(),
          sort_order: Number(form.sort_order) || 100,
          enabled: form.enabled,
          job_titles: toList(form.job_titles),
          match_terms: toList(form.match_terms),
          search_terms: toList(form.search_terms),
        },
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(
        `${form.name.trim()} ${f ? "saved" : "added"}. Applies from the next discovery run.`,
      );
      queryClient.invalidateQueries({ queryKey: ["admin", "role-families"] });
      onDone?.();
    },
    onError: (err) => setProblem(errorMessage(err)),
  });

  const submit = () => {
    if (!form.name.trim()) return setProblem("Enter a category name.");
    if (!toList(form.job_titles).length && !toList(form.match_terms).length)
      return setProblem("Add at least one job title or match phrase, or nothing will match.");
    setProblem(null);
    save.mutate();
  };

  return (
    <div className="rounded-2xl border bg-card shadow-card">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={`fam-body-${key}`}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{f ? f.name : "New category"}</span>
          {f && !f.enabled && <Pill className="bg-muted text-muted-foreground">Off</Pill>}
          {f && (
            <span className="text-xs text-muted-foreground">
              {f.job_titles.length} titles · {f.match_terms.length} phrases ·{" "}
              {f.search_terms.length} search phrases
            </span>
          )}
        </span>
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div id={`fam-body-${key}`} className="border-t px-4 py-4">
          <div className="grid gap-3 md:grid-cols-[1fr_auto_auto] md:items-end">
            <div className="space-y-1">
              <label htmlFor={`fam-name-${key}`} className="text-sm font-medium">
                Name
              </label>
              <Input
                id={`fam-name-${key}`}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={`fam-order-${key}`} className="text-sm font-medium">
                Order
              </label>
              <Input
                id={`fam-order-${key}`}
                type="number"
                value={form.sort_order}
                onChange={(e) => setForm({ ...form, sort_order: e.target.value })}
                className="w-24"
              />
            </div>
            <label className="flex items-center gap-2 pb-2 text-sm">
              <Switch
                checked={form.enabled}
                onCheckedChange={(v) => setForm({ ...form, enabled: v })}
                aria-label="Category enabled"
              />
              {form.enabled ? "Enabled" : "Off"}
            </label>
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {LIST_FIELDS.map(([field, label, help]) => (
              <div key={field} className="space-y-1">
                <label htmlFor={`fam-${field}-${key}`} className="text-sm font-medium">
                  {label}
                </label>
                <Textarea
                  id={`fam-${field}-${key}`}
                  value={form[field]}
                  onChange={(e) => setForm({ ...form, [field]: e.target.value })}
                  className="min-h-36 text-xs"
                />
                <p className="text-xs text-muted-foreground">One per line. {help}</p>
              </div>
            ))}
          </div>
          {problem && (
            <p role="alert" className="mt-3 rounded-lg bg-bubblegum/30 px-3 py-2 text-sm">
              {problem}
            </p>
          )}
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              className="rounded-full bg-spring text-ink hover:bg-spring/80"
              disabled={save.isPending}
              onClick={submit}
            >
              {save.isPending ? "Saving…" : f ? "Save category" : "Add category"}
            </Button>
            {!f && (
              <Button size="sm" variant="ghost" className="rounded-full" onClick={onDone}>
                Cancel
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
