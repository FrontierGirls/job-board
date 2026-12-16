// Production baseline: a database built from the migrations alone (what production starts from)
// contains no test accounts, jobs, runs or source approvals. Local test data lives only in the
// local Docker database and must never be copied to production (docs/11_PRODUCTION_READINESS.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb } from "./harness.mjs";

test("migrations alone: no users, jobs, runs, enabled sources or carried-over terms approvals", async () => {
  const db = await createDb();
  const q = async (sql) => (await db.query(sql)).rows;
  const count = async (t) => (await q(`select count(*)::int n from public.${t}`))[0].n;
  for (const t of ["profiles", "jobs", "job_applications", "discovery_runs", "discovery_run_sources"])
    assert.equal(await count(t), 0, `${t} must start empty`);
  assert.deepEqual(await q("select key from public.sources where enabled"), []);
  // Only the internal manual source (admin-entered roles; it can never be enabled) is pre-approved.
  assert.deepEqual(await q("select key from public.sources where terms_status = 'permitted'"), [{ key: "manual" }]);
  assert.deepEqual(await q("select key from public.sources where terms_checked_at is not null or terms_checked_by is not null"), []);
  assert.deepEqual(await q(`select key from public.sources
    where name ~* '(test|local|typo)' or notes ~* 'local (test|dev)' or config::text ~* 'example\\.(org|com)'`), []);
  assert.deepEqual(await q("select name from public.role_families where name ~* '(test|local)'"), []);
  const settings = Object.fromEntries((await q("select key, value from public.app_settings")).map((r) => [r.key, r.value]));
  assert.equal(settings.freshness_days, 18);
  assert.equal(settings.deadline_buffer_days, 7);
  assert.deepEqual(settings.target_regions, ["london", "north_west", "uk_remote"]);
  assert.equal(settings.opportunity_types.length, 8);
  assert.deepEqual(await q("select key from public.app_settings where updated_by is not null"), []);
});
