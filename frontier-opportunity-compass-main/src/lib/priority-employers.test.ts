import { describe, expect, it } from "vitest";

import { ADMIN_COLUMNS, FELLOW_COLUMNS } from "@/lib/jobs";
import { coverageOf, employerPayload, providerResults } from "@/lib/priority-employers";

describe("priority employers", () => {
  it("reports coverage categories from methods and direct status", () => {
    expect(
      coverageOf({ methods: ["adzuna", "reed", "careers_alert"], direct_status: "not_available" }),
    ).toEqual({ direct: false, aggregator: true, manual: false, permission: false });
    expect(
      coverageOf({ methods: ["careers_alert", "manual"], direct_status: "permission_required" }),
    ).toEqual({ direct: false, aggregator: false, manual: true, permission: true });
    expect(
      coverageOf({ methods: ["direct", "careers_alert"], direct_status: "available" }),
    ).toEqual({ direct: true, aggregator: false, manual: false, permission: false });
  });

  it("reads per-provider results and ignores malformed ones", () => {
    expect(providerResults({ last_result: {} })).toEqual([]);
    expect(
      providerResults({
        last_result: { adzuna: { status: "ok", found: 75, matched: 1, mismatched: 0 }, bad: 3 },
      }),
    ).toEqual([
      { provider: "adzuna", label: "Adzuna", status: "ok", found: 75, matched: 1, mismatched: 0 },
    ]);
  });

  it("builds the save payload without fields for unused methods", () => {
    const p = employerPayload({
      name: " Deloitte ",
      aliases: "Deloitte UK\nDeloitte LLP, Deloitte UK\n",
      careers_url: "",
      methods: ["careers_alert", "careers_alert"],
      adzuna_company: "Deloitte",
      reed_keywords: "Deloitte",
      direct_status: "unknown",
      direct_source_key: "x",
      alert_status: "required",
      notes: "",
    });
    expect(p).toMatchObject({
      name: "Deloitte",
      aliases: ["Deloitte UK", "Deloitte LLP"],
      methods: ["careers_alert"],
      adzuna_company: "",
      reed_keywords: "",
      direct_source_key: "",
    });
    expect(p).not.toHaveProperty("id");
  });

  it("keeps priority fields out of the Fellow columns", () => {
    expect(ADMIN_COLUMNS).toContain("priority_employer");
    expect(FELLOW_COLUMNS).not.toContain("priority");
  });
});
