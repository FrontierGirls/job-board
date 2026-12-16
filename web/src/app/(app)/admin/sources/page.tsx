import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { Badge, Notice, PageHeader, RunStatusBadge } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CONNECTOR_LABELS, EMPLOYER_CONNECTORS } from "@/lib/backend/labels";
import { formatDate, formatDateTime } from "@/lib/format";
import type { SourceRow } from "@/lib/backend/database.types";
import { addEmployerSource, setSourceEnabled, updateSource } from "../actions";

export const metadata: Metadata = { title: "Sources" };

export default async function SourcesPage() {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.from("sources").select("*").order("enabled", { ascending: false }).order("name");
  const sources = data ?? [];
  const connectors = sources.filter((s) => s.connector !== "catalogue" && s.connector !== "manual");
  const catalogue = sources.filter((s) => s.connector === "catalogue");

  return (
    <>
      <PageHeader
        title="Sources"
        description="Where discovery looks for roles. Every source starts switched off. Before enabling one, check its terms allow automated access and redistribution, note any attribution it needs, and its rate limits."
      />
      {error ? <Notice tone="bad">{error.message}</Notice> : null}

      <section aria-labelledby="connected" className="mb-10">
        <h2 id="connected" className="mb-3 text-lg font-semibold">Connected sources ({connectors.filter((s) => s.enabled).length} enabled)</h2>
        <ul className="space-y-3">
          {connectors.map((s) => <SourceCard key={s.id} source={s} />)}
        </ul>
      </section>

      <section aria-labelledby="add" className="card mb-10 p-5">
        <h2 id="add" className="text-lg font-semibold">Add an employer job board</h2>
        <p className="mb-4 text-sm text-ink-muted">
          Many employers publish their vacancies on Greenhouse, Lever, Ashby or SmartRecruiters. Open their careers page, look at the
          address of a job advert, and copy the board name.
        </p>
        <ActionForm action={addEmployerSource} className="grid gap-3 sm:grid-cols-2" resetOnSuccess>
          <div>
            <label className="label" htmlFor="new-name">Employer name</label>
            <input className="input" id="new-name" name="name" required placeholder="e.g. Acme Ltd" />
          </div>
          <div>
            <label className="label" htmlFor="new-connector">Job board platform</label>
            <select className="input" id="new-connector" name="connector" required defaultValue="">
              <option value="" disabled>Choose…</option>
              {EMPLOYER_CONNECTORS.map((c) => <option key={c.value} value={c.value}>{c.label} ({c.example})</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="new-identifier">Board name or advert link</label>
            <input className="input" id="new-identifier" name="identifier" required placeholder="e.g. acme or https://jobs.lever.co/acme" />
          </div>
          <div>
            <label className="label" htmlFor="new-website">Careers page (optional)</label>
            <input className="input" id="new-website" name="website" type="url" />
          </div>
          <div className="sm:col-span-2">
            <SubmitButton pendingText="Adding…">Add employer source</SubmitButton>
          </div>
        </ActionForm>
      </section>

      <section aria-labelledby="catalogue">
        <h2 id="catalogue" className="mb-1 text-lg font-semibold">Trusted-source catalogue</h2>
        <p className="mb-3 text-sm text-ink-muted">
          Candidates from the requirements without a permitted integration yet. Monitor them by hand (e.g. email alerts) and use “Add a job manually”.
        </p>
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th scope="col">Source</th><th scope="col">Method in catalogue</th><th scope="col">Next step</th></tr></thead>
            <tbody>
              {catalogue.map((s) => (
                <tr key={s.id}>
                  <td>{s.website ? <a className="link" href={s.website} target="_blank" rel="noopener noreferrer">{s.name}</a> : s.name}</td>
                  <td className="text-sm text-ink-muted">{s.catalogue_method}</td>
                  <td className="text-sm">{s.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function SourceCard({ source: s }: { source: SourceRow }) {
  const counts = s.last_run_status ? s.last_run_status : null;
  return (
    <li className="card p-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{s.name}</h3>
            <Badge tone={s.enabled ? "ok" : "neutral"}>{s.enabled ? "Enabled" : "Off"}</Badge>
            <Badge tone={s.terms_status === "permitted" ? "ok" : s.terms_status === "restricted" ? "bad" : "warn"}>
              Terms {s.terms_status}
            </Badge>
            <span className="text-xs text-ink-muted">{CONNECTOR_LABELS[s.connector] ?? s.connector}</span>
          </div>
          {s.notes ? <p className="mt-1 text-sm text-ink-muted">{s.notes}</p> : null}
          {s.requires_secrets.length ? (
            <p className="mt-1 text-xs text-ink-muted">Needs GitHub secrets: {s.requires_secrets.join(", ")}</p>
          ) : null}
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            {counts ? <>Last run <RunStatusBadge status={counts} /> {formatDateTime(s.last_run_at)}</> : "Not run yet"}
            {s.terms_checked_at ? <> · Terms checked {formatDate(s.terms_checked_at)}</> : null}
          </p>
          {s.last_error ? <p className="mt-1 text-xs text-bad">{s.last_error.slice(0, 300)}</p> : null}
        </div>

        <ActionForm action={setSourceEnabled} className="shrink-0 space-y-2 md:w-64">
          <input type="hidden" name="source_id" value={s.id} />
          <input type="hidden" name="enabled" value={s.enabled ? "false" : "true"} />
          {!s.enabled && s.terms_status !== "permitted" ? (
            <label className="flex items-start gap-2 text-xs">
              <input type="checkbox" name="terms_confirmed" required className="mt-0.5" />
              I have checked this source&apos;s terms, access, attribution and rate limits.
            </label>
          ) : null}
          <SubmitButton className={`btn btn-sm w-full ${s.enabled ? "btn-secondary" : "btn-primary"}`} pendingText="Saving…">
            {s.enabled ? "Disable" : "Enable"}
          </SubmitButton>
        </ActionForm>
      </div>

      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium text-brand">Settings</summary>
        <ActionForm action={updateSource} className="mt-3 grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="source_id" value={s.id} />
          <div>
            <label className="label" htmlFor={`name-${s.id}`}>Name</label>
            <input className="input" id={`name-${s.id}`} name="name" defaultValue={s.name} />
          </div>
          <div>
            <label className="label" htmlFor={`terms-${s.id}`}>Terms status</label>
            <select className="input" id={`terms-${s.id}`} name="terms_status" defaultValue={s.terms_status}>
              <option value="unverified">Unverified</option>
              <option value="permitted">Permitted (checked)</option>
              <option value="restricted">Restricted (do not use)</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor={`attr-${s.id}`}>Attribution shown to Fellows</label>
            <input className="input" id={`attr-${s.id}`} name="attribution" defaultValue={s.attribution ?? ""} />
          </div>
          <div>
            <label className="label" htmlFor={`web-${s.id}`}>Website</label>
            <input className="input" id={`web-${s.id}`} name="website" defaultValue={s.website ?? ""} />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor={`config-${s.id}`}>Connector config (JSON)</label>
            <textarea className="input min-h-24 font-mono text-xs" id={`config-${s.id}`} name="config"
              defaultValue={JSON.stringify(s.config ?? {}, null, 2)} />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor={`notes-${s.id}`}>Notes (terms checked, limits, contacts)</label>
            <textarea className="input min-h-16" id={`notes-${s.id}`} name="notes" defaultValue={s.notes ?? ""} />
          </div>
          <div className="sm:col-span-2"><SubmitButton className="btn btn-secondary btn-sm">Save settings</SubmitButton></div>
        </ActionForm>
      </details>
    </li>
  );
}
