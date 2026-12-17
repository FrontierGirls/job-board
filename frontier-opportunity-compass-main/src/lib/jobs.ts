// Job display + filtering helpers for the Fellow board and admin review.
// Data comes from Supabase: Fellows read `fellow_jobs` (published, live, public columns only);
// admins read `jobs` (RLS: admins only). No business rules live here: what Fellows may see,
// approval rules and expiry are enforced by the database.

import type { FellowJobRow, JobRow, JobStatus, Region } from "@/lib/database.types";

/** Columns the Fellow board reads. Matches the public columns of `fellow_jobs`. */
export const FELLOW_COLUMNS =
  "id, title, company, location, region, workplace_type, opportunity_type, seniority, role_family, description, salary, apply_url, posted_at, deadline, eligibility_notes, sponsorship, source_attribution, published_at, experience_min_years, experience_max_years, qualifications, languages, working_hours, employment_basis, pay_min, pay_max, pay_currency, pay_period";

/** Columns the admin review reads from `jobs` (admin-only via RLS). */
/** Fellow board query: public columns plus the relevance rank (an order, not a score). */
export const FELLOW_BOARD_COLUMNS = `${FELLOW_COLUMNS}, relevance_rank`;

export const ADMIN_COLUMNS = `${FELLOW_COLUMNS.replace(", source_attribution", "")}, attribution, status, review_flags, fit_score, verification_status, link_status, uk_eligibility, first_seen_at, is_manual, closed_reason, priority_employer_id, possible_duplicate_of, duplicate_match, fit_breakdown, source:sources(name), priority_employer:priority_employers(name)`;

export type FellowJob = FellowJobRow;

export type AdminJob = Omit<FellowJobRow, "source_attribution" | "relevance_rank"> &
  Pick<
    JobRow,
    | "attribution"
    | "status"
    | "review_flags"
    | "fit_score"
    | "verification_status"
    | "link_status"
    | "uk_eligibility"
    | "first_seen_at"
    | "is_manual"
    | "closed_reason"
    | "priority_employer_id"
    | "possible_duplicate_of"
    | "duplicate_match"
    | "fit_breakdown"
  > & { source: { name: string } | null; priority_employer: { name: string } | null };

/** A row shown on a card: Fellow rows, plus admin-only fields when the viewer is an admin. */
export type BoardJob = Omit<FellowJob, "relevance_rank"> & {
  relevance_rank?: number | undefined;
} & Partial<Omit<AdminJob, keyof FellowJob>>;

export function fromAdminRow(row: AdminJob): BoardJob {
  return { ...row, source_attribution: row.attribution };
}

// ---------------------------------------------------------------- labels

export const REGION_LABELS: Record<string, string> = {
  london: "London",
  north_west: "North West England",
  uk_remote: "Remote (UK)",
  uk_other: "Elsewhere in the UK",
  outside_uk: "Outside the UK",
  unknown: "Location to confirm",
};
export const WORKPLACE_LABELS: Record<string, string> = {
  onsite: "On-site",
  hybrid: "Hybrid",
  remote: "Remote",
  unknown: "Workplace not stated",
};
export const OPPORTUNITY_LABELS: Record<string, string> = {
  job: "Job",
  internship: "Internship",
  placement: "Placement",
  fellowship: "Fellowship",
  contract: "Contract",
  freelance: "Freelance",
  apprenticeship: "Apprenticeship",
  graduate: "Graduate scheme",
};
export const SENIORITY_LABELS: Record<string, string> = {
  entry: "Entry level",
  junior: "Junior",
  mid: "Mid level",
  senior: "Senior",
  unknown: "Level not stated",
};
export const SPONSORSHIP_LABELS: Record<string, string> = {
  offered: "Visa sponsorship offered",
  not_offered: "No visa sponsorship",
  unknown: "Sponsorship not stated",
};
export const UK_ELIGIBILITY_LABELS: Record<string, string> = {
  yes: "UK applicants eligible",
  no: "Not open to UK applicants",
  unknown: "UK eligibility unclear",
};
export const STATUS_LABELS: Record<JobStatus, string> = {
  pending: "Pending Review",
  published: "Published",
  rejected: "Rejected",
  archived: "Archived",
  expired: "Expired",
};
export const FLAG_LABELS: Record<string, string> = {
  unknown_posting_date: "Posting date unknown",
  unknown_deadline: "No closing date",
  deadline_from_advert: "Closing date read from the advert: check it",
  uk_eligibility_unclear: "UK eligibility unclear",
  location_unclear: "Location unclear",
  possible_duplicate: "Possible duplicate",
  link_unverified: "Link not verified",
  link_broken: "Link broken",
  duplicate: "Duplicate of an existing role",
  uk_eligibility_from_advert: "UK eligibility read from the advert: check it",
  pay_period_inferred: "Pay period worked out from the amount: check it",
  pay_period_unclear: "Pay period not stated",
  fellow_report: "Reported by a Fellow",
};

export const WORKING_HOURS_LABELS: Record<string, string> = {
  full_time: "Full time",
  part_time: "Part time",
  unknown: "Hours not stated",
};
export const EMPLOYMENT_BASIS_LABELS: Record<string, string> = {
  permanent: "Permanent",
  fixed_term: "Fixed term",
  contract: "Contract",
  temporary: "Temporary",
  freelance: "Freelance",
  unknown: "Basis not stated",
};
export const PAY_PERIOD_LABELS: Record<string, string> = {
  year: "per year",
  month: "per month",
  week: "per week",
  day: "per day",
  hour: "per hour",
};

const CURRENCY_SYMBOLS: Record<string, string> = { GBP: "£", EUR: "€", USD: "$" };

function money(amount: number, currency: string | null | undefined): string {
  const symbol = CURRENCY_SYMBOLS[currency ?? "GBP"];
  const n = amount.toLocaleString("en-GB", { maximumFractionDigits: amount % 1 ? 2 : 0 });
  return symbol ? `${symbol}${n}` : `${n} ${currency}`;
}

/**
 * Pay as the advert states it: "£600 per day", "£40,000–£45,000 per year". A day rate stays a day
 * rate (it is never turned into an annual estimate). Falls back to the stored salary text, which
 * ingestion only keeps when it has no unexplained figures.
 */
export function payLabel(
  j: Pick<BoardJob, "salary"> &
    Partial<Pick<BoardJob, "pay_min" | "pay_max" | "pay_currency" | "pay_period">>,
): string | null {
  const min = j.pay_min == null ? null : Number(j.pay_min);
  const max = j.pay_max == null ? null : Number(j.pay_max);
  const period =
    j.pay_period && j.pay_period !== "unknown" ? PAY_PERIOD_LABELS[j.pay_period] : null;
  if ((min != null || max != null) && period) {
    const range =
      min != null && max != null && max !== min
        ? `${money(min, j.pay_currency)}–${money(max, j.pay_currency)}`
        : min != null
          ? money(min, j.pay_currency)
          : `Up to ${money(max as number, j.pay_currency)}`;
    return `${range} ${period}`;
  }
  return j.salary?.trim() || null;
}

/** "3+ years' experience", "2–4 years' experience", or null when the advert does not say. */
export function experienceLabel(
  j: Partial<Pick<BoardJob, "experience_min_years" | "experience_max_years">>,
): string | null {
  const min = j.experience_min_years ?? null;
  const max = j.experience_max_years ?? null;
  if (min == null && max == null) return null;
  if (min != null && max != null && max > min) return `${min}–${max} years' experience`;
  if (min == null) return `Up to ${max} years' experience`;
  if (min === 0) return "No experience required";
  return `${min}+ ${min === 1 ? "year's" : "years'"} experience`;
}

/** "Contract · Full time", or null when neither is stated. */
export function employmentLabel(
  j: Partial<Pick<BoardJob, "employment_basis" | "working_hours">>,
): string | null {
  const parts = [
    j.employment_basis && j.employment_basis !== "unknown"
      ? EMPLOYMENT_BASIS_LABELS[j.employment_basis]
      : null,
    j.working_hours && j.working_hours !== "unknown" ? WORKING_HOURS_LABELS[j.working_hours] : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

export const CHECKLIST = [
  {
    key: "employer_legitimate",
    label: "Employer is legitimate",
    help: "Real organisation with a credible website or careers page.",
  },
  {
    key: "application_link_works",
    label: "Application link works",
    help: "The link reaches the live advert or application form.",
  },
  {
    key: "role_is_live",
    label: "Role is still open",
    help: "The advert is live and accepting applications.",
  },
  {
    key: "deadline_valid",
    label: "Closing date is valid",
    help: "At least 7 days away, or no deadline stated (mark uncertain and note it).",
  },
  {
    key: "uk_eligible",
    label: "Open to UK-based applicants",
    help: "London, North West England, or remote with UK eligibility confirmed.",
  },
] as const;
export type ChecklistKey = (typeof CHECKLIST)[number]["key"];

export function label(
  map: Record<string, string>,
  value: string | null | undefined,
  fallback = "—",
): string {
  if (!value) return fallback;
  return map[value] ?? value;
}

// ---------------------------------------------------------------- dates

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/London",
});

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value.length === 10 ? `${value}T12:00:00Z` : value);
  return Number.isNaN(d.getTime()) ? "—" : dateFmt.format(d);
}

/** Whole days from today (UTC) until a YYYY-MM-DD date; negative once passed; null if unknown. */
export function daysUntil(value: string | null | undefined, now: Date = new Date()): number | null {
  if (!value) return null;
  const target = Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
  const today = Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(target) ? null : Math.round((target - today) / 86_400_000);
}

/** "Expiring soon" = live deadline within 10 days. */
export const isExpiringSoon = (j: Pick<BoardJob, "deadline">, now?: Date) => {
  const d = daysUntil(j.deadline, now);
  return d !== null && d >= 0 && d <= 10;
};

// ---------------------------------------------------------------- display helpers

/** Short summary for cards and drafts: the start of the description (FR09 AI summaries are deferred). */
export function excerpt(text: string | null | undefined, max = 240): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return "No description provided. Open the advert for full details.";
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20))}…`;
}

// ---------------------------------------------------------------- North West places

/**
 * North West England places shown in the Location filter. The seven cities are always offered;
 * the large towns appear when a role is there. More specific places are listed before Manchester so
 * "Salford, Greater Manchester" is Salford. Matched against the role's stated location.
 */
const NW_CITIES: [string, string[]][] = [
  ["Salford", ["salford", "media city", "mediacity", "salford quays"]],
  ["Liverpool", ["liverpool"]],
  ["Preston", ["preston"]],
  ["Lancaster", ["lancaster"]],
  ["Chester", ["chester"]],
  ["Carlisle", ["carlisle"]],
  ["Manchester", ["manchester"]],
];
const NW_TOWNS: [string, string[]][] = [
  ["Altrincham", ["altrincham"]],
  ["Barrow-in-Furness", ["barrow in furness"]],
  ["Blackburn", ["blackburn"]],
  ["Blackpool", ["blackpool"]],
  ["Bolton", ["bolton"]],
  ["Burnley", ["burnley"]],
  ["Bury", ["bury"]],
  ["Chorley", ["chorley"]],
  ["Crewe", ["crewe"]],
  ["Kendal", ["kendal"]],
  ["Macclesfield", ["macclesfield"]],
  ["Oldham", ["oldham"]],
  ["Rochdale", ["rochdale"]],
  ["Runcorn", ["runcorn"]],
  ["Southport", ["southport"]],
  ["St Helens", ["st helens", "saint helens"]],
  ["Stockport", ["stockport"]],
  ["Trafford", ["trafford", "trafford park", "old trafford"]],
  ["Warrington", ["warrington"]],
  ["Widnes", ["widnes"]],
  ["Wigan", ["wigan"]],
  ["Wilmslow", ["wilmslow"]],
  ["Wirral", ["wirral", "birkenhead", "wallasey"]],
];
/** Matching order: towns and specific cities first, Manchester last. */
const NW_MATCH_ORDER = [...NW_TOWNS, ...NW_CITIES];
export const NW_ALL = "North West England (all)";

const normPlace = (text: string) =>
  ` ${text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;

/** The North West city or town a role is in, if its region is North West and the place is named. */
export function northWestPlace(j: Pick<BoardJob, "region" | "location">): string | null {
  if (j.region !== "north_west" || !j.location) return null;
  const t = normPlace(j.location);
  for (const [name, terms] of NW_MATCH_ORDER)
    if (terms.some((term) => t.includes(normPlace(term)))) return name;
  return null;
}

// ---------------------------------------------------------------- standard location format

// Country names and qualifiers that are not a place a Fellow would travel to.
// prettier-ignore
const COUNTRY_WORDS = new Set(
  [
    "uk", "u.k.", "united kingdom", "england", "great britain", "gb", "britain",
    "germany", "deutschland", "netherlands", "nederland", "the netherlands", "france", "spain", "españa",
    "ireland", "italy", "portugal", "poland", "belgium", "sweden", "denmark", "norway", "finland",
    "austria", "switzerland", "czechia", "czech republic", "greece", "romania", "hungary", "estonia",
    "latvia", "lithuania", "luxembourg", "croatia", "bulgaria", "slovakia", "slovenia", "cyprus", "malta",
    "usa", "us", "united states", "canada", "india", "australia",
    "europe", "emea", "eu", "dach", "worldwide", "global", "anywhere",
  ],
);
const NOT_A_PLACE =
  /^(remote|hybrid|on[- ]?site|in office|office|uk only|remote job|flexible|multiple locations)$/i;

/** The places and countries named in an advertised location, cleaned and without repeats. */
export function parseLocation(location: string | null | undefined): {
  places: string[];
  countries: string[];
  alternatives: boolean;
} {
  const text = (location ?? "").replace(/\([^)]*\)/g, " ");
  const tokens = text
    .split(/,|;|\/|\||•|\s+or\s+|\s+and\s+|\s+-\s+/i)
    .map((t) => t.replace(/\s+/g, " ").replace(/^[\s.]+|[\s.]+$/g, ""))
    .filter((t) => t && !NOT_A_PLACE.test(t));
  const places: string[] = [];
  const countries: string[] = [];
  const seen = new Set<string>();
  for (const t of tokens) {
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    (COUNTRY_WORDS.has(key) ? countries : places).push(t);
  }
  return { places, countries, alternatives: /\s+or\s+/i.test(text) };
}

/**
 * One location format everywhere: "London", "Manchester", "Remote (UK)", "North West England",
 * "Utrecht", plus "+ 3 more" when the advert lists several places. Never the advert's raw list.
 */
export function locationLabel(j: Pick<BoardJob, "region" | "location">): string {
  const { places, countries, alternatives } = parseLocation(j.location);
  let primary: string;
  switch (j.region) {
    case "london":
      primary = "London";
      break;
    case "north_west":
      primary = northWestPlace(j) ?? "North West England";
      break;
    case "uk_remote":
      return "Remote (UK)";
    case "uk_other":
      primary = places[0] ?? "Elsewhere in the UK";
      break;
    default:
      primary = places[0] ?? countries[0] ?? label(REGION_LABELS, j.region);
  }
  const p = primary.toLowerCase();
  // A short list ("Borough, South East London") describes one place; three or more places, or
  // explicit alternatives ("London or Paris"), are several.
  const several = places.length >= 3 || alternatives;
  let more = several
    ? places.filter((x) => !x.toLowerCase().includes(p) && !p.includes(x.toLowerCase())).length
    : 0;
  if (more === 0 && places.length === 0 && countries.length > 1 && primary === countries[0])
    more = countries.length - 1;
  return more > 0 ? `${primary} + ${more} more` : primary;
}

/** Every place the advert lists, when it lists more than one (shown in the role's details). */
export function allLocations(j: Pick<BoardJob, "location">): string[] {
  const { places, countries } = parseLocation(j.location);
  if (places.length > 1) return places;
  return places.length === 0 && countries.length > 1 ? countries : [];
}

/** "Full time", "Part time · Contract", "Internship · Part time"; "Job" only when nothing is stated. */
export function jobTypeLabel(
  j: Pick<BoardJob, "opportunity_type"> &
    Partial<Pick<BoardJob, "working_hours" | "employment_basis">>,
): string {
  const hours =
    j.working_hours && j.working_hours !== "unknown" ? WORKING_HOURS_LABELS[j.working_hours] : null;
  const basis =
    j.employment_basis && !["unknown", "permanent"].includes(j.employment_basis)
      ? EMPLOYMENT_BASIS_LABELS[j.employment_basis]
      : null;
  if (
    j.opportunity_type === "job" ||
    j.opportunity_type === "contract" ||
    j.opportunity_type === "freelance"
  ) {
    const parts = [
      hours,
      basis ?? (j.opportunity_type !== "job" ? OPPORTUNITY_LABELS[j.opportunity_type] : null),
    ];
    const text = parts.filter(Boolean).join(" · ");
    return text || label(OPPORTUNITY_LABELS, j.opportunity_type);
  }
  return [label(OPPORTUNITY_LABELS, j.opportunity_type), hours].filter(Boolean).join(" · ");
}

export const eligibilitySummary = (j: Pick<BoardJob, "seniority" | "workplace_type">) =>
  `${label(SENIORITY_LABELS, j.seniority)} • ${label(WORKPLACE_LABELS, j.workplace_type)}`;

// ---------------------------------------------------------------- filters

export interface Filters {
  q: string;
  family: string;
  location: string;
  type: string;
  workplace: string;
  status: string;
  sort: string;
}
export const EMPTY_FILTERS: Filters = {
  q: "",
  family: "All",
  location: "All",
  type: "All",
  workplace: "All",
  status: "All",
  sort: "Most relevant",
};

export interface FilterOptions {
  family: string[];
  location: string[];
  type: string[];
  workplace: string[];
  status: string[];
}

/** Options shown in the filter menus, built from the roles actually loaded (labels, sorted). */
const EXTRA_LOCATIONS: Region[] = ["uk_other", "unknown", "outside_uk"];

/**
 * Location filter options: London, North West England and Remote (UK) always; anything else only
 * when a role actually has it (e.g. "Location to confirm" in the admin review queue).
 */
export function locationOptions(jobs: Pick<BoardJob, "region" | "location">[]): string[] {
  const present = new Set(jobs.map((j) => j.region));
  const towns = new Set(jobs.map(northWestPlace));
  const cities = [...NW_CITIES.map(([n]) => n)].sort();
  return [
    label(REGION_LABELS, "london"),
    NW_ALL,
    ...cities,
    ...NW_TOWNS.map(([n]) => n).filter((n) => towns.has(n)),
    label(REGION_LABELS, "uk_remote"),
    ...EXTRA_LOCATIONS.filter((r) => present.has(r)).map((r) => label(REGION_LABELS, r)),
  ];
}

/** Whether a role matches the chosen Location option (a region, "North West England (all)" or a place). */
export function matchesLocation(j: Pick<BoardJob, "region" | "location">, option: string): boolean {
  if (option === "All") return true;
  if (option === NW_ALL) return j.region === "north_west";
  if (NW_MATCH_ORDER.some(([n]) => n === option)) return northWestPlace(j) === option;
  return label(REGION_LABELS, j.region) === option;
}

/**
 * Filter choices. Type, workplace and status always offer every value, and categories offer `categories`
 * (admins pass every enabled category, in Settings order), so filters are complete even before roles
 * arrive. Any other value present in the loaded roles is added after them.
 */
export function filterOptions(jobs: BoardJob[], categories: string[] = []): FilterOptions {
  const merge = (base: string[], present: (string | null | undefined)[]) => {
    const extra = present.filter((x): x is string => !!x && !base.includes(x));
    return [...base, ...Array.from(new Set(extra)).sort()];
  };
  return {
    family: merge(
      categories,
      jobs.map((j) => j.role_family),
    ),
    location: locationOptions(jobs),
    type: merge(
      Object.values(OPPORTUNITY_LABELS),
      jobs.map((j) => label(OPPORTUNITY_LABELS, j.opportunity_type)),
    ),
    workplace: merge(
      Object.values(WORKPLACE_LABELS),
      jobs.map((j) => label(WORKPLACE_LABELS, j.workplace_type)),
    ),
    status: merge(
      Object.values(STATUS_LABELS),
      jobs.map((j) => (j.status ? STATUS_LABELS[j.status] : null)),
    ),
  };
}

/** Closed roles an admin may delete from the portal (the database keeps them). */
export const DELETABLE_STATUSES = ["rejected", "archived", "expired"] as const;
export const isDeletable = (j: Pick<BoardJob, "status">) =>
  j.status !== undefined && (DELETABLE_STATUSES as readonly string[]).includes(j.status);

// ---------------------------------------------------------------- sorting

export type SortOption =
  "Most relevant" | "Newest" | "Deadline: closing soonest" | "Deadline: closing latest";
export const SORT_OPTIONS: SortOption[] = [
  "Most relevant",
  "Newest",
  "Deadline: closing soonest",
  "Deadline: closing latest",
];

/**
 * Fellow board "Sort by". "Newly added" = most recently published to the board; "Recently posted" =
 * the employer's or job board's posting date; the closing sorts match the admin deadline sorts.
 */
export const FELLOW_SORT_OPTIONS = [
  "Most relevant",
  "Newly added",
  "Recently posted",
  "Closing soon",
  "Closing latest",
] as const;

/**
 * "Newest": for admins, when the role was added to the database (first_seen_at); for Fellows, the
 * date the employer or job board posted it (posted_at), falling back to when it was published.
 */
const addedAt = (j: BoardJob) =>
  Date.parse(j.first_seen_at ?? j.posted_at ?? j.published_at ?? "") || 0;

/**
 * "Most relevant" uses the database's relevance_rank (1 = best) and otherwise keeps the given order
 * (the admin queue arrives sorted by status and match). "Newest" puts the latest additions first.
 * The deadline sorts put open closing dates first (soonest or latest), then past ones, then roles
 * with no closing date. Returns a new array.
 */
export function sortJobs(jobs: BoardJob[], option: string, now?: Date): BoardJob[] {
  // Fellow labels map onto the same orderings.
  const sort =
    option === "Recently posted"
      ? "Newest"
      : option === "Closing soon"
        ? "Deadline: closing soonest"
        : option === "Closing latest"
          ? "Deadline: closing latest"
          : option;
  const byDate = (a: BoardJob, b: BoardJob) => addedAt(b) - addedAt(a);
  if (sort === "Newly added") {
    const pub = (j: BoardJob) => Date.parse(j.published_at ?? "") || 0;
    return [...jobs].sort((a, b) => pub(b) - pub(a) || byDate(a, b));
  }
  if (sort === "Newest") return [...jobs].sort(byDate);
  if (sort === "Deadline: closing soonest" || sort === "Deadline: closing latest") {
    const dir = sort === "Deadline: closing soonest" ? 1 : -1;
    const group = (d: number | null) => (d === null ? 2 : d < 0 ? 1 : 0);
    return [...jobs].sort((a, b) => {
      const da = daysUntil(a.deadline, now);
      const db = daysUntil(b.deadline, now);
      const g = group(da) - group(db);
      if (g !== 0) return g;
      if (da === null || db === null) return byDate(a, b);
      return dir * (da - db) || byDate(a, b);
    });
  }
  return [...jobs].sort(
    (a, b) =>
      (a.relevance_rank ?? Number.MAX_SAFE_INTEGER) -
        (b.relevance_rank ?? Number.MAX_SAFE_INTEGER) ||
      (a.relevance_rank != null ? byDate(a, b) : 0),
  );
}

// ---------------------------------------------------------------- search as you type

const fold = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const words = (text: string) =>
  fold(text)
    .split(/[^a-z0-9£]+/)
    .filter(Boolean);

/**
 * Where a search matches a role, best first: 0 = the title starts with what was typed, 1 = every typed word starts
 * a word of the title, 2 = company, 3 = location or category. `null` = no match.
 * Each typed word must start a word ("a" finds "AI Analyst", "Automation…", not every role with an "a" in it).
 * Descriptions are not searched: every extra letter can then only narrow the list, never widen it.
 */
export function searchRank(job: BoardJob, query: string): number | null {
  const typed = words(query);
  if (typed.length === 0) return 0;
  const title = fold(job.title).trim();
  if (title.startsWith(fold(query).trim())) return 0;
  const fields: [number, string[]][] = [
    [1, words(job.title)],
    [2, words(job.company ?? "")],
    [
      3,
      [...words(job.location ?? ""), ...words(locationLabel(job)), ...words(job.role_family ?? "")],
    ],
  ];
  let rank = 0;
  for (const t of typed) {
    const hit = fields.find(([, ws]) => ws.some((w) => w.startsWith(t)));
    if (!hit) return null;
    rank = Math.max(rank, hit[0]);
  }
  return rank;
}

/** Best search matches first; keeps the existing order (date, relevance, status) within each group. */
export function rankBySearch(jobs: BoardJob[], query: string): BoardJob[] {
  if (!query.trim()) return jobs;
  return jobs
    .map((job, i) => ({ job, i, r: searchRank(job, query) ?? 99 }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.job);
}

export function filterJobs(jobs: BoardJob[], f: Filters, now?: Date): BoardJob[] {
  return jobs.filter(
    (j) =>
      searchRank(j, f.q) !== null &&
      (f.family === "All" || j.role_family === f.family) &&
      matchesLocation(j, f.location) &&
      (f.type === "All" || label(OPPORTUNITY_LABELS, j.opportunity_type) === f.type) &&
      (f.workplace === "All" || label(WORKPLACE_LABELS, j.workplace_type) === f.workplace) &&
      (f.status === "All" || (j.status !== undefined && STATUS_LABELS[j.status] === f.status)),
  );
}

// ---------------------------------------------------------------- weekly drafts

const deadlineText = (j: Pick<BoardJob, "deadline">) =>
  j.deadline ? `Closes ${formatDate(j.deadline)}` : "Deadline not stated";
const typeText = (j: FellowJob) => jobTypeLabel(j);
const payText = (j: FellowJob) => payLabel(j) ?? "Pay not stated";
const companyText = (j: Pick<BoardJob, "company">) => j.company ?? "Employer not stated";

export function emailDraft(jobs: FellowJob[]): string {
  const lines = jobs.map(
    (j, i) =>
      `${i + 1}. ${j.title} — ${companyText(j)}\n   ${locationLabel(j)} · ${typeText(j)} · ${payText(j)} · ${deadlineText(j)}\n   ${excerpt(j.description, 200)}\n   Apply: ${j.apply_url}`,
  );
  return `Subject: Frontier Jobs — This Week's Opportunities (${jobs.length})\n\nHi Fellows,\n\nHere are this week's hand-reviewed tech opportunities from across the UK:\n\n${lines.join("\n\n")}\n\nAs always, check eligibility on each listing before applying. Reply to this email if you'd like support with an application.\n\nBest wishes,\nThe Women into Frontier Tech team`;
}

export function whatsappDraft(jobs: FellowJob[]): string {
  return `*Frontier Jobs — this week* 🚀\n\n${jobs
    .map(
      (j) =>
        `• *${j.title}* @ ${companyText(j)} (${locationLabel(j)}) — ${payText(j)} — ${deadlineText(j)}\n  ${j.apply_url}`,
    )
    .join("\n")}\n\nCheck eligibility before applying. Good luck! 💛`;
}

// ---------------------------------------------------------------------------------------------
// Card helpers (Fellow board)

/** "Posted today", "Posted 3 days ago", "Posted 2 weeks ago"; older dates are shown in full. */
export function postedAgo(value: string | null | undefined, now: Date = new Date()): string {
  if (!value) return "Posting date not stated";
  const t = Date.parse(value.length === 10 ? `${value}T12:00:00Z` : value);
  if (Number.isNaN(t)) return "Posting date not stated";
  const days = Math.floor(
    (Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`) -
      Date.parse(`${new Date(t).toISOString().slice(0, 10)}T00:00:00Z`)) /
      86_400_000,
  );
  if (days <= 0) return "Posted today";
  if (days === 1) return "Posted yesterday";
  if (days < 14) return `Posted ${days} days ago`;
  if (days < 35) return `Posted ${Math.floor(days / 7)} weeks ago`;
  return `Posted ${formatDate(value)}`;
}

/** Up to two initials for an employer's monogram tile ("Bank of England" → "BE"). */
export function monogram(company: string | null | undefined): string {
  const words = (company ?? "")
    .replace(/\(.*?\)/g, " ")
    .split(/[\s&/,-]+/)
    .filter(
      (w) => /^[A-Za-z0-9]/.test(w) && !/^(of|the|and|for|ltd|limited|plc|llp|inc)$/i.test(w),
    );
  if (words.length === 0) return "?";
  return (words.length === 1 ? words[0]!.slice(0, 2) : words[0]![0]! + words[1]![0]!).toUpperCase();
}

const TONES = ["bg-spring", "bg-aqua", "bg-sunshine", "bg-bubblegum"] as const;
/** A stable brand colour per employer, so the same company always gets the same tile. */
export function companyTone(company: string | null | undefined): (typeof TONES)[number] {
  let h = 0;
  for (const c of (company ?? "").toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length]!;
}
