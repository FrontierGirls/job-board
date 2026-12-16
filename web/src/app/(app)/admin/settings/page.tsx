import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { Notice, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { updateSetting, upsertRoleFamily } from "../actions";

export const metadata: Metadata = { title: "Settings" };

const SETTING_LABELS: Record<string, string> = {
  freshness_days: "Maximum age of a role (days)",
  deadline_buffer_days: "Minimum days before the closing date",
  missing_runs_before_expiry: "Missed runs before an employer-board role expires",
  link_check_enabled: "Check application links",
  link_recheck_days: "Re-check live links every (days)",
  max_jobs_per_source: "Maximum listings read per source per run",
  target_regions: "Geographical eligibility",
  opportunity_types: "Supported opportunity types",
};

// List settings: "outside_uk" is never offered (the database rejects it).
const LIST_OPTIONS: Record<string, [string, string][]> = {
  target_regions: [
    ["london", "London"], ["north_west", "North West England"],
    ["uk_remote", "Remote, open to UK-based applicants"], ["uk_other", "Rest of the UK (outside the agreed criteria)"],
  ],
  opportunity_types: [
    ["job", "Jobs"], ["internship", "Internships"], ["placement", "Placements"], ["fellowship", "Fellowships"],
    ["contract", "Contracts"], ["freelance", "Freelance"], ["apprenticeship", "Apprenticeships"], ["graduate", "Graduate schemes"],
  ],
};

export default async function SettingsPage() {
  await requireAdmin();
  const supabase = await createClient();
  const [{ data: settings, error }, { data: families }] = await Promise.all([
    supabase.from("app_settings").select("*").order("key"),
    supabase.from("role_families").select("*").order("sort_order"),
  ]);

  return (
    <>
      <PageHeader title="Settings" description="Discovery rules from the requirements. Changes apply from the next discovery run." />
      {error ? <Notice tone="bad">{error.message}</Notice> : null}

      <section aria-labelledby="rules" className="mb-10">
        <h2 id="rules" className="mb-3 text-lg font-semibold">Discovery rules</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {(settings ?? []).map((s) => (
            <ActionForm key={s.key} action={updateSetting} className="card p-4">
              <input type="hidden" name="key" value={s.key} />
              <label className="label" htmlFor={`setting-${s.key}`}>{SETTING_LABELS[s.key] ?? s.key}</label>
              {s.description ? <p className="mb-2 text-xs text-ink-muted">{s.description}</p> : null}
              {Array.isArray(s.value) ? (
                <div>
                  <input type="hidden" name="kind" value="list" />
                  <div className="mb-2 grid gap-1 sm:grid-cols-2">
                    {(LIST_OPTIONS[s.key] ?? []).map(([value, text]) => (
                      <label key={value} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="value" value={value} defaultChecked={(s.value as string[]).includes(value)} /> {text}
                      </label>
                    ))}
                  </div>
                  <SubmitButton className="btn btn-secondary btn-sm" pendingText="…">Save</SubmitButton>
                </div>
              ) : (
              <div className="flex gap-2">
                {typeof s.value === "boolean" ? (
                  <select className="input" id={`setting-${s.key}`} name="value" defaultValue={String(s.value)}>
                    <option value="true">On</option>
                    <option value="false">Off</option>
                  </select>
                ) : (
                  <input className="input" id={`setting-${s.key}`} name="value" type="number" defaultValue={String(s.value)} />
                )}
                <SubmitButton className="btn btn-secondary btn-sm" pendingText="…">Save</SubmitButton>
              </div>
              )}
            </ActionForm>
          ))}
        </div>
      </section>

      <section aria-labelledby="families">
        <h2 id="families" className="mb-1 text-lg font-semibold">Role families</h2>
        <p className="mb-3 text-sm text-ink-muted">
          A job is only considered if its title contains one of the family&apos;s titles or match phrases. Search phrases are what is
          sent to keyword search sources (Adzuna, Reed); keep them few, each one costs an API call per location.
        </p>
        <div className="space-y-3">
          {[...(families ?? []), null].map((f) => (
            <details key={f?.id ?? "new"} className="card p-4">
              <summary className="cursor-pointer font-medium">
                {f ? f.name : "+ Add a role family"} {f && !f.enabled ? <span className="text-xs text-ink-muted">(off)</span> : null}
              </summary>
              <ActionForm action={upsertRoleFamily} className="mt-3 grid gap-3 md:grid-cols-3" resetOnSuccess={!f}>
                <input type="hidden" name="id" value={f?.id ?? ""} />
                <div className="md:col-span-2">
                  <label className="label" htmlFor={`fam-name-${f?.id ?? "new"}`}>Name</label>
                  <input className="input" id={`fam-name-${f?.id ?? "new"}`} name="name" required defaultValue={f?.name ?? ""} />
                </div>
                <div className="flex items-end gap-4">
                  <div>
                    <label className="label" htmlFor={`fam-order-${f?.id ?? "new"}`}>Order</label>
                    <input className="input w-24" id={`fam-order-${f?.id ?? "new"}`} name="sort_order" type="number" defaultValue={f?.sort_order ?? 200} />
                  </div>
                  <label className="flex items-center gap-2 pb-2 text-sm">
                    <input type="checkbox" name="enabled" defaultChecked={f?.enabled ?? true} /> Enabled
                  </label>
                </div>
                {([
                  ["job_titles", "Agreed job titles"],
                  ["match_terms", "Extra title phrases to match"],
                  ["search_terms", "Search phrases sent to APIs"],
                ] as const).map(([field, text]) => (
                  <div key={field}>
                    <label className="label" htmlFor={`fam-${field}-${f?.id ?? "new"}`}>{text}</label>
                    <textarea className="input min-h-32 text-xs" id={`fam-${field}-${f?.id ?? "new"}`} name={field}
                      defaultValue={(f?.[field] ?? []).join("\n")} />
                    <p className="hint">One per line.</p>
                  </div>
                ))}
                <div className="md:col-span-3"><SubmitButton className="btn btn-secondary btn-sm">Save role family</SubmitButton></div>
              </ActionForm>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
