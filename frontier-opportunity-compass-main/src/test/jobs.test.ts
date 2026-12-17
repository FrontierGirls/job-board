import { describe, expect, it } from "vitest";

import {
  FELLOW_SORT_OPTIONS,
  companyTone,
  monogram,
  postedAgo,
  EMPTY_FILTERS,
  sortJobs,
  type BoardJob,
  daysUntil,
  emailDraft,
  excerpt,
  filterJobs,
  rankBySearch,
  filterOptions,
  locationOptions,
  matchesLocation,
  northWestPlace,
  fromAdminRow,
  isExpiringSoon,
  locationLabel,
  whatsappDraft,
  type AdminJob,
  type FellowJob,
  employmentLabel,
  experienceLabel,
  payLabel,
  allLocations,
  jobTypeLabel,
} from "@/lib/jobs";
import { detailChanges, detailsToForm, validateDetailsForm } from "@/lib/admin";
import { errorMessage, safeNext } from "@/lib/errors";
import { firstName } from "@/lib/names";

// Test fixtures only: shaped like rows from the `fellow_jobs` view. Not used by the app.
const NOW = new Date("2026-12-15T09:00:00Z");
const base: FellowJob = {
  id: "00000000-0000-0000-0000-000000000001",
  title: "AI Implementation Analyst",
  company: "Example Ltd",
  location: "London, UK",
  region: "london",
  workplace_type: "hybrid",
  opportunity_type: "job",
  seniority: "entry",
  role_family: "AI Adoption & Implementation",
  description: "Help teams adopt AI tools.",
  salary: "£32,000",
  apply_url: "https://example.org/jobs/1",
  posted_at: "2026-12-10T00:00:00Z",
  deadline: "2026-12-20",
  eligibility_notes: null,
  sponsorship: "unknown",
  source_attribution: "Jobs by Example",
  published_at: "2026-12-14T10:00:00Z",
  relevance_rank: 2,
  experience_min_years: null,
  experience_max_years: null,
  qualifications: [],
  languages: [],
  working_hours: "unknown",
  employment_basis: "unknown",
  pay_min: null,
  pay_max: null,
  pay_currency: null,
  pay_period: "unknown",
};
const jobs: FellowJob[] = [
  base,
  {
    ...base,
    id: "2",
    title: "Business Analyst",
    company: "Beta",
    region: "north_west",
    location: "Manchester",
    workplace_type: "onsite",
    deadline: null,
    role_family: "Business Analysis",
  },
  {
    ...base,
    id: "3",
    title: "Automation Specialist",
    company: "Gamma",
    region: "uk_remote",
    workplace_type: "remote",
    opportunity_type: "contract",
    deadline: "2027-01-30",
  },
];

describe("dates", () => {
  it("counts whole days until a deadline and handles unknown dates", () => {
    expect(daysUntil("2026-12-20", NOW)).toBe(5);
    expect(daysUntil("2026-12-14", NOW)).toBe(-1);
    expect(daysUntil(null, NOW)).toBeNull();
  });
  it("treats live deadlines within 10 days as expiring soon", () => {
    expect(isExpiringSoon({ deadline: "2026-12-20" }, NOW)).toBe(true);
    expect(isExpiringSoon({ deadline: "2027-01-30" }, NOW)).toBe(false);
    expect(isExpiringSoon({ deadline: null }, NOW)).toBe(false);
  });
});

describe("filters", () => {
  it("search narrows letter by letter from the start of words, best matches first", () => {
    const ids = (q: string) =>
      rankBySearch(filterJobs(jobs, { ...EMPTY_FILTERS, q }, NOW), q).map((j) => j.id);
    // "a": titles starting with A first (AI…, Automation…), then a word starting with A (Business Analyst).
    expect(ids("a")).toEqual([base.id, "3", "2"]);
    expect(ids("au")).toEqual(["3"]);
    expect(ids("an")).toEqual([base.id, "2"]); // "…Analyst" in both titles
    expect(ids("busi")).toEqual(["2"]);
    expect(ids("b")).toEqual(["2"]); // not every role containing a "b"
    expect(ids("ai imp")).toEqual([base.id, "3"]); // title first, then the category match
    expect(ids("beta")).toEqual(["2"]); // company
    expect(ids("adopt")).toEqual([base.id, "3"]); // category ("AI Adoption…")
    expect(ids("help")).toEqual([]); // descriptions are not searched
    // Each extra letter only narrows the list.
    for (const word of ["analyst", "automation", "manchester"])
      for (let i = 1; i < word.length; i++)
        expect(ids(word.slice(0, i + 1)).every((id) => ids(word.slice(0, i)).includes(id))).toBe(
          true,
        );
    expect(ids("zzz")).toEqual([]);
    expect(ids("  ")).toEqual([base.id, "2", "3"]);
  });
  it("searches title, company and location", () => {
    expect(filterJobs(jobs, { ...EMPTY_FILTERS, q: "gamma" }, NOW).map((j) => j.id)).toEqual(["3"]);
    expect(filterJobs(jobs, { ...EMPTY_FILTERS, q: "manchester" }, NOW).map((j) => j.id)).toEqual([
      "2",
    ]);
  });
  it("filters by location, workplace and type labels", () => {
    expect(
      filterJobs(jobs, { ...EMPTY_FILTERS, location: "North West England" }, NOW).map((j) => j.id),
    ).toEqual(["2"]);
    expect(
      filterJobs(jobs, { ...EMPTY_FILTERS, workplace: "Remote" }, NOW).map((j) => j.id),
    ).toEqual(["3"]);
    expect(filterJobs(jobs, { ...EMPTY_FILTERS, type: "Contract" }, NOW).map((j) => j.id)).toEqual([
      "3",
    ]);
  });
  it("builds filter options from the loaded roles", () => {
    const o = filterOptions(jobs);
    expect(o.location.slice(0, 3)).toEqual(["London", "North West England (all)", "Carlisle"]);
    expect(o.location.at(-1)).toBe("Remote (UK)");
    expect(o.workplace).toEqual(["On-site", "Hybrid", "Remote", "Workplace not stated"]);
  });
  it("offers every filter choice even when no roles are loaded (a new or quiet board)", () => {
    const o = filterOptions([], ["AI Adoption & Implementation", "Automation"]);
    expect(o.family).toEqual(["AI Adoption & Implementation", "Automation"]);
    expect(o.type).toContain("Internship");
    expect(o.type).toHaveLength(8);
    expect(o.workplace).toHaveLength(4);
    expect(o.status).toEqual(["Pending Review", "Published", "Rejected", "Archived", "Expired"]);
    expect(o.location).toContain("Manchester");
    // Categories present in roles but not passed in are still offered (Fellows pass none).
    expect(filterOptions(jobs).family).toEqual([
      "AI Adoption & Implementation",
      "Business Analysis",
    ]);
  });
});

describe("display", () => {
  it("shortens long descriptions at a word boundary", () => {
    const text = "word ".repeat(100);
    const out = excerpt(text, 50);
    expect(out.length).toBeLessThanOrEqual(51);
    expect(out.endsWith("…")).toBe(true);
    expect(excerpt(null)).toMatch(/No description/);
  });
  it("shows the raw location when the region is unknown", () => {
    expect(locationLabel({ region: "unknown", location: "Somewhere" })).toBe("Somewhere");
    expect(locationLabel({ region: "uk_remote", location: "Anywhere" })).toBe("Remote (UK)");
  });
  it("maps admin rows to board rows using the stored attribution", () => {
    const row = {
      ...base,
      attribution: "Via Example",
      status: "pending",
      review_flags: [],
      fit_score: 80,
    } as unknown as AdminJob;
    expect(fromAdminRow(row).source_attribution).toBe("Via Example");
  });
});

describe("weekly drafts", () => {
  it("lists each role with its real apply link and never internal fields", () => {
    const email = emailDraft(jobs);
    expect(email).toContain("This Week's Opportunities (3)");
    expect(email).toContain("Apply: https://example.org/jobs/1");
    expect(email).toContain("Deadline not stated");
    expect(email).not.toMatch(/match|fit|score/i);
    const wa = whatsappDraft(jobs);
    expect(wa).toContain("*Business Analyst* @ Beta (Manchester)");
  });
});

describe("security helpers", () => {
  it("only allows same-site relative redirects", () => {
    expect(safeNext("/jobs")).toBe("/jobs");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext(undefined, "/login")).toBe("/login");
  });
  it("maps permission and session errors to friendly messages", () => {
    expect(errorMessage({ code: "42501", message: "x" })).toMatch(/permission/);
    expect(errorMessage({ code: "PGRST301", message: "JWT expired" })).toMatch(
      /session has expired/,
    );
    expect(errorMessage({ code: "22023", message: "Checklist incomplete" })).toBe(
      "Checklist incomplete",
    );
  });
});

describe("welcome name", () => {
  it("uses the first word of the profile name", () => {
    expect(firstName("Tomisin Bamidele")).toBe("Tomisin");
    expect(firstName("  Ada  ")).toBe("Ada");
    expect(firstName("")).toBeNull();
    expect(firstName(null)).toBeNull();
  });
});

describe("sorting", () => {
  const rows = [
    { ...base, id: "a", relevance_rank: 3, published_at: "2026-12-15T09:00:00Z" },
    { ...base, id: "b", relevance_rank: 1, published_at: "2026-12-01T09:00:00Z" },
    { ...base, id: "c", relevance_rank: 2, published_at: "2026-12-10T09:00:00Z" },
  ];
  it("orders by relevance rank (1 = best) by default", () => {
    expect(sortJobs(rows, EMPTY_FILTERS.sort).map((j) => j.id)).toEqual(["b", "c", "a"]);
  });
  it("orders Fellows' Newest by the date the source posted the role, not when it was published", () => {
    const fellow = [
      {
        ...base,
        id: "old-post",
        posted_at: "2026-11-20T00:00:00Z",
        published_at: "2026-12-15T09:00:00Z",
      },
      {
        ...base,
        id: "new-post",
        posted_at: "2026-12-12T00:00:00Z",
        published_at: "2026-12-01T09:00:00Z",
      },
      { ...base, id: "no-date", posted_at: null, published_at: "2026-12-10T09:00:00Z" },
    ];
    expect(sortJobs(fellow, "Newest").map((j) => j.id)).toEqual([
      "new-post",
      "no-date",
      "old-post",
    ]);
  });
  it("orders admin rows by when they were added to the database", () => {
    const admin = [
      {
        ...base,
        id: "x",
        first_seen_at: "2026-12-01T09:00:00Z",
        published_at: "2026-12-15T09:00:00Z",
      },
      { ...base, id: "y", first_seen_at: "2026-12-14T09:00:00Z", published_at: null },
    ];
    expect(sortJobs(admin, "Newest").map((j) => j.id)).toEqual(["y", "x"]);
  });
  it("keeps the given order for Most relevant when there is no relevance rank (admin queue)", () => {
    const admin = rows.map((r) => ({ ...r, relevance_rank: undefined }));
    expect(sortJobs(admin, "Most relevant").map((j) => j.id)).toEqual(["a", "b", "c"]);
  });
  it("orders by deadline both ways; past and missing closing dates go last", () => {
    const d = [
      { ...base, id: "late", deadline: "2027-01-30" },
      { ...base, id: "none", deadline: null },
      { ...base, id: "soon", deadline: "2026-12-20" },
      { ...base, id: "past", deadline: "2026-12-01" },
      { ...base, id: "mid", deadline: "2027-01-05" },
    ];
    expect(sortJobs(d, "Deadline: closing soonest", NOW).map((j) => j.id)).toEqual([
      "soon",
      "mid",
      "late",
      "past",
      "none",
    ]);
    expect(sortJobs(d, "Deadline: closing latest", NOW).map((j) => j.id)).toEqual([
      "late",
      "mid",
      "soon",
      "past",
      "none",
    ]);
  });
  it("does not mutate the input", () => {
    sortJobs(rows, "Newest");
    expect(rows.map((j) => j.id)).toEqual(["a", "b", "c"]);
  });
});

const NW_CITY_OPTIONS = [
  "Carlisle",
  "Chester",
  "Lancaster",
  "Liverpool",
  "Manchester",
  "Preston",
  "Salford",
];

describe("location filter options", () => {
  it("always offers London, the North West and its seven cities, and Remote (UK)", () => {
    expect(locationOptions([])).toEqual([
      "London",
      "North West England (all)",
      ...NW_CITY_OPTIONS,
      "Remote (UK)",
    ]);
  });
  it("adds North West towns and other locations only when a role has them", () => {
    const o = locationOptions([
      { region: "unknown", location: "Somewhere" },
      { region: "north_west", location: "Stockport, Greater Manchester" },
    ]);
    expect(o).toContain("Stockport");
    expect(o).not.toContain("Bolton");
    expect(o.at(-1)).toBe("Location to confirm");
  });
  it("names the North West place and matches it in the filter", () => {
    const salford = {
      region: "north_west" as const,
      location: "MediaCity, Salford, Greater Manchester",
    };
    const manc = { region: "north_west" as const, location: "Manchester" };
    const nw = { region: "north_west" as const, location: "North West England" };
    expect(northWestPlace(salford)).toBe("Salford");
    expect(locationLabel(manc)).toBe("Manchester");
    expect(locationLabel(nw)).toBe("North West England");
    expect(matchesLocation(salford, "Salford")).toBe(true);
    expect(matchesLocation(salford, "Manchester")).toBe(false);
    expect(matchesLocation(nw, "North West England (all)")).toBe(true);
    expect(matchesLocation({ region: "london", location: "Chester Road, London" }, "Chester")).toBe(
      false,
    );
  });
});

describe("card helpers", () => {
  const now = new Date("2026-12-16T15:00:00Z");
  it("describes how long ago a role was posted", () => {
    expect(postedAgo("2026-12-16T08:00:00Z", now)).toBe("Posted today");
    expect(postedAgo("2026-12-15", now)).toBe("Posted yesterday");
    expect(postedAgo("2026-12-11", now)).toBe("Posted 5 days ago");
    expect(postedAgo("2026-11-30", now)).toBe("Posted 2 weeks ago");
    expect(postedAgo("2026-09-01", now)).toMatch(/^Posted \d/);
    expect(postedAgo(null, now)).toBe("Posting date not stated");
  });
  it("builds employer monograms and stable tones", () => {
    expect(monogram("Bank of England")).toBe("BE");
    expect(monogram("Ramp")).toBe("RA");
    expect(monogram("PwC (UK)")).toBe("PW");
    expect(monogram(null)).toBe("?");
    expect(companyTone("Ramp")).toBe(companyTone("ramp"));
  });
});

describe("Fellow sort options", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const role = (
    id: string,
    published_at: string,
    posted_at: string | null,
    deadline: string | null,
  ) => ({ id, title: id, published_at, posted_at, deadline }) as unknown as BoardJob;
  const jobs = [
    role("a", "2026-12-10T09:00:00Z", "2026-12-15", "2027-01-20"),
    role("b", "2026-12-16T09:00:00Z", "2026-11-20", null),
    role("c", "2026-12-12T09:00:00Z", "2026-12-01", "2026-12-20"),
  ];
  const ids = (sort: string) =>
    sortJobs(jobs, sort, now)
      .map((j) => j.id)
      .join("");
  it("offers the five Fellow sorts", () => {
    expect(FELLOW_SORT_OPTIONS).toEqual([
      "Most relevant",
      "Newly added",
      "Recently posted",
      "Closing soon",
      "Closing latest",
    ]);
  });
  it("orders by board date, posting date and closing date", () => {
    expect(ids("Newly added")).toBe("bca");
    expect(ids("Recently posted")).toBe("acb");
    expect(ids("Closing soon")).toBe("cab");
    expect(ids("Closing latest")).toBe("acb");
  });
});

describe("extracted listing details", () => {
  it("keeps a contractor day rate as a day rate", () => {
    expect(
      payLabel({ ...base, salary: null, pay_min: 600, pay_currency: "GBP", pay_period: "day" }),
    ).toBe("£600 per day");
    expect(
      payLabel({
        ...base,
        pay_min: 40000,
        pay_max: 45000,
        pay_currency: "GBP",
        pay_period: "year",
      }),
    ).toBe("£40,000–£45,000 per year");
    expect(
      payLabel({ ...base, pay_min: null, pay_max: 30, pay_currency: "GBP", pay_period: "hour" }),
    ).toBe("Up to £30 per hour");
  });
  it("falls back to the advert's salary text when the period is unknown", () => {
    expect(payLabel({ ...base, salary: "Competitive", pay_min: 500, pay_period: "unknown" })).toBe(
      "Competitive",
    );
    expect(payLabel({ ...base, salary: null })).toBeNull();
  });
  it("describes experience and employment", () => {
    expect(experienceLabel({ experience_min_years: 3, experience_max_years: null })).toBe(
      "3+ years' experience",
    );
    expect(experienceLabel({ experience_min_years: 2, experience_max_years: 4 })).toBe(
      "2–4 years' experience",
    );
    expect(experienceLabel({ experience_min_years: 1 })).toBe("1+ year's experience");
    expect(experienceLabel({})).toBeNull();
    expect(employmentLabel({ employment_basis: "contract", working_hours: "full_time" })).toBe(
      "Contract · Full time",
    );
    expect(employmentLabel({ employment_basis: "unknown", working_hours: "unknown" })).toBeNull();
  });
});

describe("admin details form", () => {
  const row = {
    experience_min_years: 3,
    experience_max_years: null,
    qualifications: ["PRINCE2"],
    languages: [],
    working_hours: "full_time",
    employment_basis: "contract",
    pay_min: "600.00",
    pay_max: null,
    pay_currency: "GBP",
    pay_period: "day",
  };
  it("round-trips a row without reporting changes", () => {
    expect(detailChanges(row, detailsToForm(row))).toEqual({});
  });
  it("sends lists as arrays and the pay fields together", () => {
    const form = { ...detailsToForm(row), qualifications: "PRINCE2, PMP, PMP", pay_max: "650" };
    expect(detailChanges(row, form)).toEqual({
      qualifications: ["PRINCE2", "PMP"],
      pay_min: "600",
      pay_max: "650",
      pay_currency: "GBP",
      pay_period: "day",
    });
  });
  it("validates numbers, ranges and the pay period", () => {
    const ok = detailsToForm(row);
    expect(validateDetailsForm(ok)).toBeNull();
    expect(validateDetailsForm({ ...ok, pay_min: "abc" })).toMatch(/numbers/);
    expect(validateDetailsForm({ ...ok, experience_min_years: "2.5" })).toMatch(/whole/);
    expect(validateDetailsForm({ ...ok, pay_max: "100" })).toMatch(/below the minimum/);
    expect(validateDetailsForm({ ...ok, pay_period: "unknown" })).toMatch(/per year/);
    expect(validateDetailsForm({ ...ok, pay_currency: "pounds" })).toMatch(/three-letter/);
  });
});

describe("standard location format", () => {
  const loc = (region: FellowJob["region"], location: string | null) =>
    locationLabel({ region, location });
  it("shows one tidy place", () => {
    expect(loc("london", "London, UK, London, United Kingdom")).toBe("London");
    expect(loc("london", "London, , United Kingdom")).toBe("London");
    expect(loc("london", "Borough, South East London")).toBe("London");
    expect(loc("north_west", "Manchester, Greater Manchester")).toBe("Manchester");
    expect(loc("north_west", null)).toBe("North West England");
    expect(loc("uk_remote", "Germany, Germany")).toBe("Remote (UK)");
    expect(loc("unknown", "Utrecht, Utrecht, Nederland")).toBe("Utrecht");
  });
  it("summarises long lists instead of printing them", () => {
    expect(
      loc(
        "london",
        "London, Birmingham, Manchester, Newcastle upon Tyne, Edinburgh, Belfast, , United Kingdom",
      ),
    ).toBe("London + 5 more");
    expect(loc("london", "London or Paris")).toBe("London + 1 more");
    expect(
      loc("unknown", "Germany, France, Spain, Italy, Portugal, Netherlands, Ireland, Poland"),
    ).toBe("Germany + 7 more");
  });
  it("lists every place for the details panel", () => {
    expect(allLocations({ location: "London or Paris" })).toEqual(["London", "Paris"]);
    expect(allLocations({ location: "London, UK" })).toEqual([]);
  });
});

describe("job type label", () => {
  it("prefers full or part time over the generic Job", () => {
    expect(jobTypeLabel({ opportunity_type: "job", working_hours: "full_time" })).toBe("Full time");
    expect(
      jobTypeLabel({
        opportunity_type: "job",
        working_hours: "part_time",
        employment_basis: "contract",
      }),
    ).toBe("Part time · Contract");
    expect(jobTypeLabel({ opportunity_type: "job", working_hours: "unknown" })).toBe("Job");
    expect(jobTypeLabel({ opportunity_type: "contract", working_hours: "full_time" })).toBe(
      "Full time · Contract",
    );
    expect(jobTypeLabel({ opportunity_type: "internship", working_hours: "part_time" })).toBe(
      "Internship · Part time",
    );
  });
});
