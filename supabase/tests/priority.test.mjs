// Priority Employer Discovery: registry, tagging, admin API, ingestion results and API-usage tracking.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createDb, createUser, as, rejects, job } from "./harness.mjs";

let db, adminId, fellowId, adzunaId, runId;
const svc = (fn) => as(db, "service_role", null, fn);
const admin = (fn) => as(db, "authenticated", adminId, fn);
const fellow = (fn) => as(db, "authenticated", fellowId, fn);
const anon = (fn) => as(db, "anon", null, fn);
const employer = async (name) => (await db.query("select * from public.priority_employers where name = $1", [name])).rows[0];
const jobByExt = async (ext) =>
  (await db.query("select * from public.jobs where source_id = $1 and source_job_id = $2", [adzunaId, ext])).rows[0];
const upsert = (rows) => svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3) as r", [runId, adzunaId, JSON.stringify(rows)]));

before(async () => {
  db = await createDb();
  adminId = await createUser(db, "admin@example.org", { role: "admin" });
  fellowId = await createUser(db, "fellow@example.org");
  adzunaId = (await db.query("select id from public.sources where key = 'adzuna'")).rows[0].id;
  runId = (await svc(() => db.query("select (public.ingest_start_run(null, 'manual', null)).id"))).rows[0].id;
});

test("seeded registry: the 13 client-prioritised employers, none marked operational before a run", async () => {
  const rows = (await db.query("select name, methods, adzuna_company, integration_status, last_checked_at, enabled from public.priority_employers order by name")).rows;
  assert.deepEqual(rows.map((r) => r.name), ["Akamai", "Amazon", "BT Group", "Deloitte", "Meta", "NatWest Group", "PwC UK",
    "SAP", "Siemens", "Snap Inc.", "Virgin Media O2", "Visa", "Vodafone"]);
  for (const r of rows) {
    assert.notEqual(r.integration_status, "operational", `${r.name} must not start operational`);
    assert.equal(r.last_checked_at, null);
    assert.equal(r.enabled, true);
    if (r.methods.includes("adzuna")) assert.ok(r.adzuna_company, `${r.name} needs an Adzuna company name`);
  }
  // Employers Adzuna does not recognise are not searched there.
  for (const name of ["Meta", "Snap Inc.", "Akamai", "PwC UK", "Visa"]) {
    const r = rows.find((x) => x.name === name);
    assert.ok(!r.methods.includes("adzuna"), `${name} has no Adzuna search`);
  }
  assert.equal(rows.find((r) => r.name === "Meta").integration_status, "not_configured");
  const visa = await employer("Visa");
  assert.equal(visa.direct_status, "available");
  assert.ok(visa.direct_source_id, "Visa links to its SmartRecruiters board");
});

test("name matching is exact after normalising, never a substring", async () => {
  const norm = async (s) => (await db.query("select public.normalise_employer_name($1) n", [s])).rows[0].n;
  assert.equal(await norm("Deloitte LLP"), "deloitte");
  assert.equal(await norm("  PwC UK "), "pwc");
  assert.equal(await norm("Amazon UK Services Ltd."), "amazon uk services");
  assert.equal(await norm("AT&T Inc."), "at and t");
  assert.equal(await norm("Virgin Media O2"), "virgin media o2");
  assert.equal(await norm(""), null);

  await upsert([
    job({ source_job_id: "p-1", company: "Deloitte LLP", title: "AI Adoption Analyst" }),
    job({ source_job_id: "p-2", company: "Snap Surveys", title: "Data Analyst" }),
    job({ source_job_id: "p-3", company: "Recruiter for Deloitte", title: "Business Analyst" }),
    job({ source_job_id: "p-4", company: "Amazon Flex", title: "Delivery Partner" }),
    job({ source_job_id: "p-5", company: "AWS", title: "Solutions Architect" }),
  ]);
  const deloitte = await employer("Deloitte");
  const amazon = await employer("Amazon");
  assert.equal((await jobByExt("p-1")).priority_employer_id, deloitte.id);
  assert.equal((await jobByExt("p-2")).priority_employer_id, null, "Snap Surveys is not Snap Inc.");
  assert.equal((await jobByExt("p-3")).priority_employer_id, null, "a recruiter mentioning Deloitte is not Deloitte");
  assert.equal((await jobByExt("p-4")).priority_employer_id, null, "Amazon Flex is not included");
  assert.equal((await jobByExt("p-5")).priority_employer_id, amazon.id, "aliases count");
  assert.equal((await jobByExt("p-1")).status, "pending", "priority roles still wait for review");
});

test("fellows and anonymous users cannot see the registry or the tag", async () => {
  assert.equal((await fellow(() => db.query("select * from public.priority_employers"))).rows.length, 0);
  await rejects(anon(() => db.query("select * from public.priority_employers")), /permission denied/);
  const cols = (await db.query("select column_name from information_schema.columns where table_schema='public' and table_name='fellow_jobs'")).rows.map((r) => r.column_name);
  assert.ok(!cols.includes("priority_employer_id"), "fellow view must not expose priority tags");
  for (const fn of ["admin_upsert_priority_employer('{\"name\":\"X\"}')", "admin_priority_coverage()"]) {
    await rejects(fellow(() => db.query(`select * from public.${fn}`)), /Administrator access required/);
  }
  await rejects(fellow(() => db.query("select public.ingest_record_priority_results(null, '[]')")), /permission denied/);
  await rejects(fellow(() => db.query("select public.ingest_api_usage('adzuna')")), /permission denied/);
  await rejects(admin(() => db.query("select public.ingest_api_usage('adzuna')")), /permission denied/);
  await rejects(fellow(() => db.query("select public.normalise_employer_name('x')")), /permission denied/);
});

test("admins add, edit, enable and disable employers; tags follow", async () => {
  await rejects(admin(() => db.query("select public.admin_upsert_priority_employer($1)", [JSON.stringify({ name: "" })])), /Give the employer a name/);
  await rejects(admin(() => db.query("select public.admin_upsert_priority_employer($1)", [JSON.stringify({ name: "X", methods: ["scrape"] })])), /Unknown discovery method/);
  await rejects(admin(() => db.query("select public.admin_upsert_priority_employer($1)", [JSON.stringify({ name: "X", methods: ["adzuna"] })])), /needs the employer's company name/);
  await rejects(admin(() => db.query("select public.admin_upsert_priority_employer($1)", [JSON.stringify({ name: "Deloitte Digital Ltd" })])), /already belongs to Deloitte/);
  await rejects(admin(() => db.query("select public.admin_upsert_priority_employer($1)", [JSON.stringify({ name: "X", careers_url: "javascript:alert(1)" })])), /web address/);

  await upsert([job({ source_job_id: "p-6", company: "Monzo Bank Ltd", title: "Operations Analyst" })]);
  const created = (await admin(() => db.query("select * from public.admin_upsert_priority_employer($1)", [JSON.stringify({
    name: "Monzo", aliases: ["Monzo Bank"], careers_url: "https://monzo.com/careers", methods: ["careers_alert", "manual"],
  })]))).rows[0];
  assert.equal(created.integration_status, "not_configured");
  assert.equal(created.updated_by, adminId);
  assert.equal((await jobByExt("p-6")).priority_employer_id, created.id, "existing roles are tagged when an employer is added");

  const edited = (await admin(() => db.query("select * from public.admin_upsert_priority_employer($1)", [JSON.stringify({
    id: created.id, name: "Monzo", aliases: ["Monzo Bank"], methods: ["adzuna", "manual"], adzuna_company: "Monzo",
  })]))).rows[0];
  assert.equal(edited.integration_status, "untested", "a new search method is untested until a run");

  await admin(() => db.query("select public.admin_set_priority_employer_enabled($1, false)", [created.id]));
  assert.equal((await jobByExt("p-6")).priority_employer_id, null, "disabled employers are not tagged");
  await admin(() => db.query("select public.admin_set_priority_employer_enabled($1, true)", [created.id]));
  assert.equal((await jobByExt("p-6")).priority_employer_id, created.id);

  const cov = (await admin(() => db.query("select * from public.admin_priority_coverage()"))).rows;
  const deloitte = await employer("Deloitte");
  assert.equal(cov.find((c) => c.employer_id === deloitte.id).pending, 1);
});

test("ingestion records what each search actually returned", async () => {
  const deloitte = await employer("Deloitte");
  const vodafone = await employer("Vodafone");
  const bt = await employer("BT Group");
  await svc(() => db.query("select public.ingest_record_priority_results($1, $2)", [runId, JSON.stringify([
    { employer_id: deloitte.id, provider: "adzuna", status: "ok", calls: 2, found: 60, matched: 4, mismatched: 0 },
    { employer_id: deloitte.id, provider: "reed", status: "not_configured", calls: 0, found: 0, note: "REED_API_KEY not set" },
    { employer_id: vodafone.id, provider: "adzuna", status: "ok", calls: 1, found: 0, matched: 0 },
    { employer_id: bt.id, provider: "adzuna", status: "company_not_recognised", calls: 1, note: "HTTP 400" },
  ])]));
  const d = await employer("Deloitte");
  assert.equal(d.integration_status, "operational");
  assert.equal(d.last_found, 60);
  assert.equal(d.last_matched, 4);
  assert.ok(d.last_success_at && d.last_checked_at);
  assert.equal(d.last_result.reed.status, "not_configured");
  assert.equal((await employer("Vodafone")).integration_status, "no_results");
  const b = await employer("BT Group");
  assert.equal(b.integration_status, "failing", "a failed search is never reported as operational");
  assert.equal(b.last_success_at, null);
});

test("API usage is summed from recorded run counts", async () => {
  await svc(() => db.query("select public.ingest_record_source_result($1, $2, 'success', $3, null, 10)",
    [runId, adzunaId, JSON.stringify({ fetched: 1, api_calls: { adzuna: 23, reed: 2 } })]));
  const u = (await svc(() => db.query("select public.ingest_api_usage('adzuna') u"))).rows[0].u;
  assert.deepEqual(u, { day: 23, week: 23, month: 23 });
});

test("Adzuna limits are validated settings", async () => {
  await admin(() => db.query("select public.admin_update_setting('adzuna_calls_per_run', '40')"));
  await rejects(admin(() => db.query("select public.admin_update_setting('adzuna_calls_per_run', '900')")), /out of the allowed range/);
  await rejects(fellow(() => db.query("select public.admin_update_setting('adzuna_calls_per_day', '10')")), /Administrator access required/);
  const v = (await db.query("select value from public.app_settings where key = 'adzuna_calls_per_month'")).rows[0].value;
  assert.equal(v, 2500);
});

test("admins delete an employer from the list; its roles stay and only lose the tag", async () => {
  await upsert([job({ source_job_id: "p-del", company: "Revolut Ltd", title: "Operations Analyst" })]);
  const created = (await admin(() => db.query("select * from public.admin_upsert_priority_employer($1)", [JSON.stringify({
    name: "Revolut", methods: ["careers_alert", "manual"],
  })]))).rows[0];
  const before = await jobByExt("p-del");
  assert.equal(before.priority_employer_id, created.id);

  await rejects(fellow(() => db.query("select public.admin_delete_priority_employer($1)", [created.id])), /admin|permission/i);
  await rejects(anon(() => db.query("select public.admin_delete_priority_employer($1)", [created.id])), /permission/i);

  const out = (await admin(() => db.query("select public.admin_delete_priority_employer($1) as r", [created.id]))).rows[0].r;
  assert.deepEqual(out, { name: "Revolut", untagged_jobs: 1 });
  assert.equal(await employer("Revolut"), undefined);
  const after = await jobByExt("p-del");
  assert.ok(after, "the role itself is not deleted");
  assert.equal(after.priority_employer_id, null);
  assert.equal(after.status, before.status);
  assert.equal(after.title, before.title);

  await rejects(admin(() => db.query("select public.admin_delete_priority_employer($1)", [created.id])), /not found/);
  // The name is free again: it can be re-added later.
  await admin(() => db.query("select public.admin_upsert_priority_employer($1)", [JSON.stringify({ name: "Revolut" })]));
});
