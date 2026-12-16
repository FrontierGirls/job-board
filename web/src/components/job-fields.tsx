import { Field, SelectOptions } from "@/components/ui";
import {
  ELIGIBILITY_LABELS, OPPORTUNITY_LABELS, REGION_LABELS, SENIORITY_LABELS, SPONSORSHIP_LABELS, WORKPLACE_LABELS,
} from "@/lib/backend/labels";
import type { JobRow } from "@/lib/backend/database.types";

type Values = Partial<Pick<JobRow,
  "title" | "company" | "location" | "region" | "workplace_type" | "opportunity_type" | "seniority" | "role_family" |
  "description" | "salary" | "apply_url" | "posted_at" | "deadline" | "uk_eligibility" | "eligibility_notes" |
  "sponsorship" | "internal_notes" | "source_url">>;

/** Editable job fields, shared by "Add a job" and "Edit job". Plain inputs, no client JS. */
export function JobFields({ values = {}, families, showSourceUrl = false }: { values?: Values; families: string[]; showSourceUrl?: boolean }) {
  const v = (k: keyof Values) => (values[k] ?? "") as string;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Field label="Job title" htmlFor="title"><input className="input" id="title" name="title" required defaultValue={v("title")} /></Field>
      </div>
      <Field label="Company" htmlFor="company"><input className="input" id="company" name="company" defaultValue={v("company")} /></Field>
      <Field label="Location (as advertised)" htmlFor="location"><input className="input" id="location" name="location" defaultValue={v("location")} /></Field>
      <Field label="Region" htmlFor="region">
        <select className="input" id="region" name="region" defaultValue={v("region") || "unknown"}><SelectOptions options={REGION_LABELS} /></select>
      </Field>
      <Field label="Workplace" htmlFor="workplace_type">
        <select className="input" id="workplace_type" name="workplace_type" defaultValue={v("workplace_type") || "unknown"}><SelectOptions options={WORKPLACE_LABELS} /></select>
      </Field>
      <Field label="Opportunity type" htmlFor="opportunity_type">
        <select className="input" id="opportunity_type" name="opportunity_type" defaultValue={v("opportunity_type") || "job"}><SelectOptions options={OPPORTUNITY_LABELS} /></select>
      </Field>
      <Field label="Level" htmlFor="seniority">
        <select className="input" id="seniority" name="seniority" defaultValue={v("seniority") || "unknown"}><SelectOptions options={SENIORITY_LABELS} /></select>
      </Field>
      <Field label="Role family" htmlFor="role_family">
        <select className="input" id="role_family" name="role_family" defaultValue={v("role_family")}>
          <option value="">Not set</option>
          {families.map((f) => <option key={f} value={f}>{f}</option>)}
          {v("role_family") && !families.includes(v("role_family")) ? <option value={v("role_family")}>{v("role_family")}</option> : null}
        </select>
      </Field>
      <Field label="Salary (only if stated)" htmlFor="salary"><input className="input" id="salary" name="salary" defaultValue={v("salary")} /></Field>
      <div className="sm:col-span-2">
        <Field label="Application link" htmlFor="apply_url" hint="The employer's own advert or application page where possible.">
          <input className="input" id="apply_url" name="apply_url" type="url" required defaultValue={v("apply_url")} />
        </Field>
      </div>
      {showSourceUrl ? (
        <div className="sm:col-span-2">
          <Field label="Where you found it (optional)" htmlFor="source_url"><input className="input" id="source_url" name="source_url" type="url" defaultValue={v("source_url")} /></Field>
        </div>
      ) : null}
      <Field label="Posted on" htmlFor="posted_at" hint="Leave blank if unknown. Never use an 'updated' date.">
        <input className="input" id="posted_at" name="posted_at" type="date" defaultValue={v("posted_at").slice(0, 10)} />
      </Field>
      <Field label="Closing date" htmlFor="deadline" hint="Leave blank if the advert does not state one.">
        <input className="input" id="deadline" name="deadline" type="date" defaultValue={v("deadline")} />
      </Field>
      <Field label="UK eligibility" htmlFor="uk_eligibility">
        <select className="input" id="uk_eligibility" name="uk_eligibility" defaultValue={v("uk_eligibility") || "unknown"}><SelectOptions options={ELIGIBILITY_LABELS} /></select>
      </Field>
      <Field label="Visa sponsorship" htmlFor="sponsorship">
        <select className="input" id="sponsorship" name="sponsorship" defaultValue={v("sponsorship") || "unknown"}><SelectOptions options={SPONSORSHIP_LABELS} /></select>
      </Field>
      <div className="sm:col-span-2">
        <Field label="Employer requirements shown to Fellows" htmlFor="eligibility_notes" hint="Experience, right to work, clearance etc., as stated by the employer. One per line.">
          <textarea className="input min-h-20" id="eligibility_notes" name="eligibility_notes" defaultValue={v("eligibility_notes")} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Description" htmlFor="description">
          <textarea className="input min-h-48" id="description" name="description" defaultValue={v("description")} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Internal notes (admins only)" htmlFor="internal_notes">
          <textarea className="input min-h-16" id="internal_notes" name="internal_notes" defaultValue={v("internal_notes")} />
        </Field>
      </div>
    </div>
  );
}
