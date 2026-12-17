// Admin helpers shared by the Sources, Discovery and job editor screens.
// Mirrors web/src/lib/backend/labels.ts and web/src/app/(app)/admin/actions.ts so both
// frontends send the same payloads to the same database functions.

import type { Json, RunStatus } from "@/lib/database.types";

export const CONNECTOR_LABELS: Record<string, string> = {
  adzuna: "Adzuna API",
  reed: "Reed API",
  arbeitnow: "Arbeitnow API",
  himalayas: "Himalayas API",
  remotive: "Remotive API",
  remoteok: "Remote OK API",
  weworkremotely: "We Work Remotely RSS",
  greenhouse: "Greenhouse board",
  lever: "Lever board",
  ashby: "Ashby board",
  smartrecruiters: "SmartRecruiters board",
  manual: "Manual entry",
  catalogue: "Catalogue only",
};

export const EMPLOYER_CONNECTORS = [
  {
    value: "greenhouse",
    label: "Greenhouse",
    field: "board_token",
    example: "job-boards.greenhouse.io/<board>",
  },
  { value: "lever", label: "Lever", field: "company", example: "jobs.lever.co/<company>" },
  { value: "ashby", label: "Ashby", field: "organization", example: "jobs.ashbyhq.com/<org>" },
  {
    value: "smartrecruiters",
    label: "SmartRecruiters",
    field: "company_id",
    example: "jobs.smartrecruiters.com/<CompanyId>",
  },
] as const;
export type EmployerConnector = (typeof EMPLOYER_CONNECTORS)[number]["value"];

export const RUN_STATUS_LABELS: Record<string, string> = {
  queued: "Queued",
  running: "Running",
  completed: "Completed",
  partial_failure: "Partly failed",
  failed: "Failed",
  success: "Success",
  skipped: "Skipped",
};

export const RUN_STATUS_TONE: Record<string, string> = {
  queued: "bg-sunshine/60",
  running: "bg-aqua",
  completed: "bg-spring",
  success: "bg-spring",
  partial_failure: "bg-sunshine",
  failed: "bg-bubblegum/70",
  skipped: "bg-muted",
};

export const TRIGGER_LABELS: Record<string, string> = {
  admin: "Admin portal",
  schedule: "Daily schedule",
  manual: "GitHub (manual)",
};

export const isActiveRun = (status: RunStatus | string | null | undefined) =>
  status === "queued" || status === "running";

/**
 * Accepts a board name or any advert / board link and returns the identifier the connector needs,
 * e.g. "https://job-boards.greenhouse.io/monzo/jobs/123" → "monzo",
 * "https://jobs.lever.co/acme?team=x" → "acme". Mirrors addEmployerSource in web/.
 */
export function parseBoardIdentifier(input: string): string {
  const text = input.trim();
  if (!/^https?:\/\//i.test(text)) return text.split(/[/?#\s]/)[0] ?? "";
  try {
    const url = new URL(text);
    // boards-api.greenhouse.io/v1/boards/<token>/jobs and the embed form ?for=<token>
    const forParam = url.searchParams.get("for");
    if (forParam) return forParam;
    const parts = url.pathname.split("/").filter(Boolean);
    const boards = parts.indexOf("boards");
    if (boards >= 0 && parts[boards + 1]) return parts[boards + 1] ?? "";
    const companies = parts.indexOf("companies");
    if (companies >= 0 && parts[companies + 1]) return parts[companies + 1] ?? "";
    if (parts[0] === "posting-api" && parts[2]) return parts[2];
    if (parts[0] === "v0" && parts[1] === "postings" && parts[2]) return parts[2];
    return parts[0] ?? "";
  } catch {
    return "";
  }
}

/** Source key: lowercase letters, numbers, hyphens/underscores, 2–63 chars (checked again in SQL). */
export function sourceKey(connector: string, identifier: string): string {
  return `${connector}-${identifier}`
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 63);
}

/** Payload for admin_upsert_source when adding an employer board. */
export function employerSourcePayload(input: {
  connector: string;
  identifier: string;
  name: string;
  website?: string;
  notes?: string;
}): { key: string; name: string; connector: EmployerConnector; config: Json; [k: string]: Json } {
  const connector = EMPLOYER_CONNECTORS.find((c) => c.value === input.connector);
  if (!connector) throw new Error("Choose the employer's job board platform.");
  const identifier = parseBoardIdentifier(input.identifier);
  const name = input.name.trim();
  if (!name || !identifier) throw new Error("Enter the employer name and the board name or link.");
  return {
    key: sourceKey(connector.value, identifier),
    name,
    connector: connector.value,
    config: { [connector.field]: identifier, company_name: name },
    website: input.website?.trim() ?? "",
    attribution: `${name} careers`,
    notes: input.notes?.trim() ?? "",
  };
}

/** Parses the config editor's text. Throws a friendly message if it is not a JSON object. */
export function parseConfig(text: string): Record<string, Json> {
  let value: unknown;
  try {
    value = JSON.parse(text.trim() || "{}");
  } catch {
    throw new Error('Config must be valid JSON, e.g. {"board_token": "acme"}.');
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error('Config must be a JSON object, e.g. {"board_token": "acme"}.');
  }
  return value as Record<string, Json>;
}

// ------------------------------------------------------------------ run statistics

export type SourceCounts = {
  fetched?: number;
  matched?: number;
  new?: number;
  updated?: number;
  flagged?: number;
  dropped?: Record<string, number>;
  expired_missing?: number;
};

export type SourceRunLite = {
  source_id: string;
  status: "success" | "failed" | "skipped";
  counts: Json;
  error: string | null;
  created_at: string;
};

export type SourceStats = {
  runs: number;
  failures: number;
  fetched: number;
  matched: number;
  added: number;
  lastError: string | null;
  lastStatus: SourceRunLite["status"] | null;
  lastAt: string | null;
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Totals per source over the given recent runs (newest first). */
export function sourceStats(rows: SourceRunLite[]): Map<string, SourceStats> {
  const out = new Map<string, SourceStats>();
  for (const r of rows) {
    const c = (r.counts ?? {}) as SourceCounts;
    const s = out.get(r.source_id) ?? {
      runs: 0,
      failures: 0,
      fetched: 0,
      matched: 0,
      added: 0,
      lastError: null,
      lastStatus: null,
      lastAt: null,
    };
    if (s.lastAt === null) {
      s.lastAt = r.created_at;
      s.lastStatus = r.status;
      s.lastError = r.error;
    }
    s.runs += 1;
    if (r.status === "failed") s.failures += 1;
    s.fetched += num(c.fetched);
    s.matched += num(c.matched);
    s.added += num(c.new);
    out.set(r.source_id, s);
  }
  return out;
}

/** "too senior: 12 · outside UK: 30" from a dropped-reasons object. */
export function droppedSummary(dropped: unknown): string {
  if (!dropped || typeof dropped !== "object") return "";
  return Object.entries(dropped as Record<string, number>)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k.replaceAll("_", " ")}: ${v}`)
    .join(" · ");
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null) return "—";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
}

// ------------------------------------------------------------------ job editor

/** Fields admin_create_job / admin_update_job accept (same list as the SQL allow-list). */
export const EDITABLE_JOB_FIELDS = [
  "title",
  "company",
  "location",
  "region",
  "workplace_type",
  "opportunity_type",
  "seniority",
  "role_family",
  "description",
  "salary",
  "apply_url",
  "posted_at",
  "deadline",
  "uk_eligibility",
  "eligibility_notes",
  "sponsorship",
  "internal_notes",
] as const;
export type EditableJobField = (typeof EDITABLE_JOB_FIELDS)[number];
export type JobForm = Record<EditableJobField, string>;

export const EMPTY_JOB_FORM: JobForm = {
  title: "",
  company: "",
  location: "",
  region: "unknown",
  workplace_type: "unknown",
  opportunity_type: "job",
  seniority: "unknown",
  role_family: "",
  description: "",
  salary: "",
  apply_url: "",
  posted_at: "",
  deadline: "",
  uk_eligibility: "unknown",
  eligibility_notes: "",
  sponsorship: "unknown",
  internal_notes: "",
};

function normalise(field: string, value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = String(value).trim();
  return field === "posted_at" ? text.slice(0, 10) : text;
}

/** Form values from a jobs row (dates trimmed to yyyy-mm-dd for date inputs). */
export function jobToForm(row: Partial<Record<EditableJobField, unknown>>): JobForm {
  const form = { ...EMPTY_JOB_FORM };
  for (const f of EDITABLE_JOB_FIELDS) form[f] = normalise(f, row[f]) || EMPTY_JOB_FORM[f];
  return form;
}

/**
 * Only the fields that changed (blank → null), so only those get locked against
 * rediscovery overwriting them. Mirrors updateJob in web/.
 */
export function changedFields(
  current: Partial<Record<EditableJobField, unknown>>,
  form: JobForm,
): Record<string, string | null> {
  // Compare against the row as the form would show it, so form defaults ("unknown") for
  // empty values are not mistaken for edits (an edit locks the field against rediscovery).
  const baseline = jobToForm(current);
  const changes: Record<string, string | null> = {};
  for (const f of EDITABLE_JOB_FIELDS) {
    const next = form[f].trim();
    if (next !== baseline[f]) changes[f] = next || null;
  }
  return changes;
}

/** Payload for admin_create_job: non-empty fields only. */
export function createPayload(form: JobForm): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of EDITABLE_JOB_FIELDS) {
    const v = form[f].trim();
    if (v) out[f] = v;
  }
  return out;
}

// ---------------------------------------------------------------- details read from the advert

/** Details ingestion reads from the advert (20261217000100); admins can correct them. */
export const DETAIL_FIELDS = [
  "experience_min_years",
  "experience_max_years",
  "qualifications",
  "languages",
  "working_hours",
  "employment_basis",
  "pay_min",
  "pay_max",
  "pay_currency",
  "pay_period",
] as const;
export type DetailField = (typeof DETAIL_FIELDS)[number];
export type DetailsForm = Record<DetailField, string>;

export const EMPTY_DETAILS_FORM: DetailsForm = {
  experience_min_years: "",
  experience_max_years: "",
  qualifications: "",
  languages: "",
  working_hours: "unknown",
  employment_basis: "unknown",
  pay_min: "",
  pay_max: "",
  pay_currency: "GBP",
  pay_period: "unknown",
};

const LIST_FIELDS = new Set<DetailField>(["qualifications", "languages"]);
const NUMBER_FIELDS = new Set<DetailField>([
  "experience_min_years",
  "experience_max_years",
  "pay_min",
  "pay_max",
]);
const PAY_FIELDS = new Set<DetailField>(["pay_min", "pay_max", "pay_currency", "pay_period"]);
const splitList = (v: string) => [
  ...new Set(
    v
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
  ),
];

export function detailsToForm(row: Partial<Record<DetailField, unknown>>): DetailsForm {
  const form = { ...EMPTY_DETAILS_FORM };
  for (const f of DETAIL_FIELDS) {
    const v = row[f];
    if (v === null || v === undefined || v === "") continue;
    form[f] = Array.isArray(v) ? v.join(", ") : String(Number.isNaN(Number(v)) ? v : Number(v));
  }
  if (!row.pay_min && !row.pay_max && !row.pay_currency) form.pay_currency = "GBP";
  return form;
}

/**
 * Changed details, typed for admin_update_job (lists as arrays, blanks as null). Pay is saved as a
 * group so the amount and its period stay consistent; every saved field is locked against discovery.
 */
export function detailChanges(
  current: Partial<Record<DetailField, unknown>>,
  form: DetailsForm,
): Record<string, string | string[] | null> {
  const baseline = detailsToForm(current);
  const changed = DETAIL_FIELDS.filter((f) =>
    LIST_FIELDS.has(f)
      ? splitList(form[f]).join("|") !== splitList(baseline[f]).join("|")
      : form[f].trim() !== baseline[f],
  );
  const out: Record<string, string | string[] | null> = {};
  const fields = new Set(changed);
  if (changed.some((f) => PAY_FIELDS.has(f))) PAY_FIELDS.forEach((f) => fields.add(f));
  for (const f of fields) {
    const v = form[f].trim();
    out[f] = LIST_FIELDS.has(f)
      ? splitList(v)
      : f === "pay_currency"
        ? v.toUpperCase() || null
        : v || null;
  }
  return out;
}

export function validateDetailsForm(form: DetailsForm): string | null {
  for (const f of NUMBER_FIELDS) {
    const v = form[f].trim();
    if (v && !(Number.isFinite(Number(v)) && Number(v) >= 0))
      return "Experience and pay must be numbers (or blank).";
    if (v && f.startsWith("experience") && !Number.isInteger(Number(v)))
      return "Years of experience must be a whole number.";
  }
  const lo = Number(form.experience_min_years),
    hi = Number(form.experience_max_years);
  if (form.experience_min_years && form.experience_max_years && hi < lo)
    return "Maximum years of experience is below the minimum.";
  const pmin = Number(form.pay_min),
    pmax = Number(form.pay_max);
  if (form.pay_min && form.pay_max && pmax < pmin) return "Maximum pay is below the minimum.";
  if (form.pay_currency.trim() && !/^[a-z]{3}$/i.test(form.pay_currency.trim()))
    return "Pay currency is a three-letter code such as GBP.";
  if ((form.pay_min.trim() || form.pay_max.trim()) && form.pay_period === "unknown")
    return "Choose whether the pay is per year, month, week, day or hour.";
  return null;
}

/** Client-side checks that match the database's own (the database still enforces them). */
export function validateJobForm(form: JobForm): string | null {
  if (!form.title.trim()) return "Enter a job title.";
  if (!/^https?:\/\//i.test(form.apply_url.trim()))
    return "Enter an application link starting with http:// or https://.";
  if (form.deadline && form.posted_at && form.deadline < form.posted_at)
    return "The closing date is before the posted date.";
  return null;
}

/** Plain-English next step for common source errors (the raw error is still shown). */
export function sourceErrorHint(error: string | null | undefined): string | null {
  if (!error) return null;
  const e = error.toLowerCase();
  if (/http 404|http 410/.test(e))
    return "The board was not found. The board name may be wrong, or the employer has moved to another platform. Check it in Settings.";
  if (/http 401|http 403/.test(e))
    return "Access was refused. For Adzuna or Reed, check the API keys with your technical contact; otherwise the source may now block automated access, so switch it off.";
  if (/http 429/.test(e))
    return "The source is rate-limiting requests. It will usually recover on the next run.";
  if (/http 5\d\d|timeout|timed out|connecterror|connection/.test(e))
    return "The source was unavailable. This is usually temporary; nothing was expired because of it.";
  if (/missing '|config/.test(e))
    return "The source's settings are incomplete. Open Settings and add the board name.";
  if (/adzuna_app|reed_api_key|secret|api key/.test(e))
    return "API keys are missing. Ask your technical contact to add them to the GitHub secrets.";
  return null;
}

// ------------------------------------------------------------------ people

export const INVITATION_LABELS: Record<string, string> = {
  invited: "Invited, not signed in yet",
  joined: "Joined",
  not_signed_in: "No sign-in yet",
};

export const INVITE_RESULT_LABELS: Record<string, string> = {
  invited: "Invitation sent",
  already_registered: "Already has an account",
  invalid: "Not a valid email",
  error: "Failed",
};

/** Same splitting and de-duplication as the invite-users Edge Function. */
export function parseEmails(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\s,;]+/)
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}

export const MAX_INVITES_PER_CALL = 100;

// ------------------------------------------------------------------ settings

export const SETTING_LABELS: Record<string, string> = {
  freshness_days: "Maximum age of a role (days)",
  deadline_buffer_days: "Minimum days before the closing date",
  missing_runs_before_expiry: "Missed runs before an employer-board role expires",
  link_check_enabled: "Check application links",
  link_recheck_days: "Re-check live links every (days)",
  max_jobs_per_source: "Maximum listings read per source per run",
  adzuna_calls_per_run: "Adzuna calls per discovery run",
  adzuna_calls_per_day: "Adzuna daily call limit",
  adzuna_calls_per_week: "Adzuna weekly call limit",
  adzuna_calls_per_month: "Adzuna monthly call limit",
  target_regions: "Geographical eligibility",
  opportunity_types: "Supported opportunity types",
};

/** Ranges enforced by admin_update_setting (shown as hints and checked before saving). */
export const SETTING_RANGES: Record<string, [number, number]> = {
  freshness_days: [1, 90],
  deadline_buffer_days: [0, 60],
  missing_runs_before_expiry: [1, 10],
  link_recheck_days: [1, 30],
  max_jobs_per_source: [10, 5000],
  adzuna_calls_per_run: [0, 250],
  adzuna_calls_per_day: [0, 1000000],
  adzuna_calls_per_week: [0, 1000000],
  adzuna_calls_per_month: [0, 1000000],
};

/** Selectable regions. "Outside the UK" is deliberately not offered (the database rejects it). */
export const REGION_OPTIONS = [
  { value: "london", label: "London" },
  { value: "north_west", label: "North West England" },
  { value: "uk_remote", label: "Remote, open to UK-based applicants" },
  { value: "uk_other", label: "Rest of the UK (outside the agreed criteria)" },
] as const;

export const AGREED_REGIONS = ["london", "north_west", "uk_remote"];

export const OPPORTUNITY_TYPE_OPTIONS = [
  { value: "job", label: "Jobs" },
  { value: "internship", label: "Internships" },
  { value: "placement", label: "Placements" },
  { value: "fellowship", label: "Fellowships" },
  { value: "contract", label: "Contracts" },
  { value: "freelance", label: "Freelance" },
  { value: "apprenticeship", label: "Apprenticeships" },
  { value: "graduate", label: "Graduate schemes" },
] as const;

/** Validates a numeric setting the way the database does; returns an error message or null. */
export function checkNumberSetting(key: string, raw: string): string | null {
  const range = SETTING_RANGES[key];
  const n = Number(raw);
  if (!raw.trim() || !Number.isInteger(n)) return "Enter a whole number.";
  if (range && (n < range[0] || n > range[1]))
    return `Enter a number from ${range[0]} to ${range[1]}.`;
  return null;
}

/** "one\ntwo, three" → ["one", "two", "three"] (same as web/ role family form). */
export const toList = (text: string) =>
  text
    .split(/\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);
