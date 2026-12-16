import { describe, expect, it } from "vitest";

import {
  EMPTY_JOB_FORM,
  changedFields,
  createPayload,
  droppedSummary,
  employerSourcePayload,
  jobToForm,
  parseBoardIdentifier,
  parseConfig,
  parseEmails,
  checkNumberSetting,
  toList,
  REGION_OPTIONS,
  sourceErrorHint,
  sourceKey,
  sourceStats,
  validateJobForm,
} from "@/lib/admin";

describe("employer boards", () => {
  it("extracts the board identifier from names and links", () => {
    expect(parseBoardIdentifier("monzo")).toBe("monzo");
    expect(parseBoardIdentifier(" https://job-boards.greenhouse.io/monzo/jobs/8143930 ")).toBe(
      "monzo",
    );
    expect(parseBoardIdentifier("https://boards.greenhouse.io/embed/job_board?for=deliveroo")).toBe(
      "deliveroo",
    );
    expect(parseBoardIdentifier("https://boards-api.greenhouse.io/v1/boards/wise/jobs")).toBe(
      "wise",
    );
    expect(parseBoardIdentifier("https://jobs.lever.co/palantir/abc-123?lever-source=x")).toBe(
      "palantir",
    );
    expect(parseBoardIdentifier("https://jobs.eu.lever.co/acme")).toBe("acme");
    expect(parseBoardIdentifier("https://jobs.ashbyhq.com/ramp/34413f8d")).toBe("ramp");
    expect(
      parseBoardIdentifier("https://jobs.smartrecruiters.com/BoschGroup/744000167289709"),
    ).toBe("BoschGroup");
    expect(parseBoardIdentifier("https://api.smartrecruiters.com/v1/companies/Visa/postings")).toBe(
      "Visa",
    );
    expect(parseBoardIdentifier("not a url/at all")).toBe("not");
    expect(parseBoardIdentifier("")).toBe("");
  });

  it("builds a safe source key", () => {
    expect(sourceKey("greenhouse", "Monzo")).toBe("greenhouse-monzo");
    expect(sourceKey("smartrecruiters", "Bosch Group!!")).toBe("smartrecruiters-bosch-group");
    expect(sourceKey("lever", "x".repeat(100))).toHaveLength(63);
  });

  it("builds the admin_upsert_source payload the same way as web/", () => {
    expect(
      employerSourcePayload({
        connector: "lever",
        identifier: "https://jobs.lever.co/acme/123",
        name: " Acme ",
      }),
    ).toEqual({
      key: "lever-acme",
      name: "Acme",
      connector: "lever",
      config: { company: "acme", company_name: "Acme" },
      website: "",
      attribution: "Acme careers",
      notes: "",
    });
    expect(() => employerSourcePayload({ connector: "x", identifier: "a", name: "A" })).toThrow(
      /platform/,
    );
    expect(() => employerSourcePayload({ connector: "ashby", identifier: "", name: "A" })).toThrow(
      /board name/,
    );
  });

  it("only accepts a JSON object as connector config", () => {
    expect(parseConfig('{"board_token":"monzo"}')).toEqual({ board_token: "monzo" });
    expect(parseConfig("  ")).toEqual({});
    expect(() => parseConfig("[1]")).toThrow(/object/);
    expect(() => parseConfig("{bad")).toThrow(/valid JSON/);
  });
});

describe("source statistics", () => {
  const rows = [
    {
      source_id: "a",
      status: "failed" as const,
      counts: {},
      error: "HTTP 404",
      created_at: "2026-12-15T10:00:00Z",
    },
    {
      source_id: "a",
      status: "success" as const,
      counts: { fetched: 100, matched: 4, new: 3 },
      error: null,
      created_at: "2026-12-14T10:00:00Z",
    },
    {
      source_id: "b",
      status: "success" as const,
      counts: { fetched: 10, matched: 1, new: 0 },
      error: null,
      created_at: "2026-12-15T10:00:00Z",
    },
  ];

  it("totals runs per source and keeps the newest status and error", () => {
    const s = sourceStats(rows);
    expect(s.get("a")).toEqual({
      runs: 2,
      failures: 1,
      fetched: 100,
      matched: 4,
      added: 3,
      lastError: "HTTP 404",
      lastStatus: "failed",
      lastAt: "2026-12-15T10:00:00Z",
    });
    expect(s.get("b")?.added).toBe(0);
  });

  it("summarises why roles were skipped, biggest first", () => {
    expect(droppedSummary({ too_senior: 2, outside_uk: 30 })).toBe(
      "outside uk: 30 · too senior: 2",
    );
    expect(droppedSummary(null)).toBe("");
  });
});

describe("job editor", () => {
  const row = {
    title: "Automation Analyst",
    company: "Acme",
    region: "north_west",
    posted_at: "2026-12-10T09:30:00+00:00",
    deadline: null,
    apply_url: "https://acme.example/jobs/1",
    role_family: null,
  };

  it("loads a row into the form with dates trimmed and blanks defaulted", () => {
    const form = jobToForm(row);
    expect(form.posted_at).toBe("2026-12-10");
    expect(form.deadline).toBe("");
    expect(form.seniority).toBe("unknown");
    expect(form.role_family).toBe("");
  });

  it("sends only changed fields, with blanks as null", () => {
    const form = { ...jobToForm(row), title: "Automation Analyst ", company: "", salary: "£30k" };
    expect(changedFields(row, form)).toEqual({ company: null, salary: "£30k" });
    expect(changedFields(row, jobToForm(row))).toEqual({});
  });

  it("creates with non-empty fields only", () => {
    expect(
      createPayload({ ...EMPTY_JOB_FORM, title: " Analyst ", apply_url: "https://x.example" }),
    ).toEqual({
      title: "Analyst",
      apply_url: "https://x.example",
      region: "unknown",
      workplace_type: "unknown",
      opportunity_type: "job",
      seniority: "unknown",
      uk_eligibility: "unknown",
      sponsorship: "unknown",
    });
  });

  it("validates like the database does", () => {
    expect(validateJobForm(EMPTY_JOB_FORM)).toMatch(/title/);
    expect(validateJobForm({ ...EMPTY_JOB_FORM, title: "A", apply_url: "ftp://x" })).toMatch(
      /link/,
    );
    expect(
      validateJobForm({
        ...EMPTY_JOB_FORM,
        title: "A",
        apply_url: "https://x.example",
        posted_at: "2026-12-10",
        deadline: "2026-12-01",
      }),
    ).toMatch(/before/);
    expect(
      validateJobForm({ ...EMPTY_JOB_FORM, title: "A", apply_url: "https://x.example" }),
    ).toBeNull();
  });
});

describe("source error hints", () => {
  it("explains common failures in plain English", () => {
    expect(
      sourceErrorHint(
        "HttpError: GET https://boards-api.greenhouse.io/v1/boards/x/jobs returned HTTP 404",
      ),
    ).toMatch(/board was not found/);
    expect(sourceErrorHint("returned HTTP 403")).toMatch(/refused/);
    expect(sourceErrorHint("ReadTimeout: timed out")).toMatch(/temporary/);
    expect(sourceErrorHint("greenhouse source is missing 'board_token' in its config")).toMatch(
      /Settings/,
    );
    expect(sourceErrorHint("something odd")).toBeNull();
    expect(sourceErrorHint(null)).toBeNull();
  });
});

describe("people and settings helpers", () => {
  it("splits and de-duplicates invite emails like the Edge Function", () => {
    expect(parseEmails(" A@x.org\nb@x.org, a@x.org;c@x.org  ")).toEqual([
      "a@x.org",
      "b@x.org",
      "c@x.org",
    ]);
    expect(parseEmails("")).toEqual([]);
  });

  it("checks numeric settings against the database ranges", () => {
    expect(checkNumberSetting("freshness_days", "18")).toBeNull();
    expect(checkNumberSetting("freshness_days", "0")).toMatch(/1 to 90/);
    expect(checkNumberSetting("freshness_days", "3.5")).toMatch(/whole number/);
    expect(checkNumberSetting("deadline_buffer_days", "")).toMatch(/whole number/);
  });

  it("never offers 'outside the UK' as a region", () => {
    expect(REGION_OPTIONS.map((r) => r.value)).not.toContain("outside_uk");
  });

  it("turns lines into a clean list", () => {
    expect(toList("AI Analyst\n\n Automation Lead ,Ops")).toEqual([
      "AI Analyst",
      "Automation Lead",
      "Ops",
    ]);
  });
});

describe("Greenhouse EU-hosted boards", () => {
  it("reads the board token from EU and standard Greenhouse links", () => {
    expect(
      parseBoardIdentifier("https://job-boards.eu.greenhouse.io/baringa/jobs/4937373101"),
    ).toBe("baringa");
    expect(parseBoardIdentifier("https://job-boards.eu.greenhouse.io/physicsx")).toBe("physicsx");
    expect(parseBoardIdentifier("https://job-boards.greenhouse.io/monzo/jobs/123")).toBe("monzo");
    expect(
      parseBoardIdentifier("https://boards-api.greenhouse.io/v1/boards/speechmatics/jobs"),
    ).toBe("speechmatics");
  });
});
