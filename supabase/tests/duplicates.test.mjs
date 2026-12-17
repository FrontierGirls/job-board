// Duplicate detection and extracted listing details (20261217000100).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createDb, createUser, as, rejects, job } from "./harness.mjs";

let db, adminId, fellowId, adzuna, reed, runId;
const svc = (fn) => as(db, "service_role", null, fn);
const admin = (fn) => as(db, "authenticated", adminId, fn);
const fellow = (fn) => as(db, "authenticated", fellowId, fn);
const anon = (fn) => as(db, "anon", null, fn);
const upsert = async (src, rows) =>
  (await svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3) as r", [runId, src, JSON.stringify(rows)]))).rows[0].r;
const byExt = async (ext) => (await db.query("select * from public.jobs where source_job_id = $1", [ext])).rows[0];

before(async () => {
  db = await createDb();
  adminId = await createUser(db, "admin@example.org", { role: "admin" });
  fellowId = await createUser(db, "fellow@example.org");
  adzuna = (await db.query("select id from public.sources where key = 'adzuna'")).rows[0].id;
  reed = (await db.query("select id from public.sources where key = 'reed'")).rows[0].id;
  runId = (await svc(() => db.query("select (public.ingest_start_run(null, 'manual', null)).id"))).rows[0].id;
});

test("the same advert from another board is linked to the existing role and never queued", async () => {
  await upsert(adzuna, [job({ source_job_id: "a-1", title: "Automation Analyst", company: "Contoso Ltd",
    apply_url: "https://contoso.example/careers/automation-analyst?utm_source=adzuna" })]);
  const res = await upsert(reed, [job({ source_job_id: "r-1", title: "Automation Analyst (Hybrid)", company: "Contoso",
    apply_url: "https://www.contoso.example/careers/automation-analyst/?utm_campaign=reed#apply" })]);
  assert.equal(res.duplicates_linked, 1);
  assert.equal(res.new, 0);
  const original = await byExt("a-1"), dup = await byExt("r-1");
  assert.equal(original.status, "pending");
  assert.equal(dup.status, "rejected");
  assert.equal(dup.closed_reason, "duplicate");
  assert.ok(dup.hidden_at, "hidden from the admin lists");
  assert.equal(dup.possible_duplicate_of, original.id);
  assert.equal(dup.duplicate_match.certainty, "certain");
  assert.ok(dup.duplicate_match.reasons.includes("same_application_link"));
  const ev = (await db.query("select action, to_status from public.job_events where job_id = $1", [dup.id])).rows;
  assert.deepEqual(ev, [{ action: "discovered", to_status: "rejected" }]);

  // Rediscovery keeps it linked and out of the queue.
  await upsert(reed, [job({ source_job_id: "r-1", title: "Automation Analyst (Hybrid)", company: "Contoso",
    apply_url: "https://www.contoso.example/careers/automation-analyst/" })]);
  assert.equal((await byExt("r-1")).status, "rejected");

  // The admin sees it on the original role.
  const d = (await admin(() => db.query("select public.admin_duplicate_details($1) as d", [original.id]))).rows[0].d;
  assert.equal(d.linked.length, 1);
  assert.equal(d.linked[0].id, dup.id);
});

test("the same employer job ID or reference number is a certain duplicate, also through employer aliases", async () => {
  await upsert(adzuna, [job({ source_job_id: "a-gh", title: "AI Operations Associate", company: "Initech",
    apply_url: "https://boards.greenhouse.io/initech/jobs/4012345678" })]);
  await upsert(reed, [job({ source_job_id: "r-gh", title: "AI Ops Associate", company: "Initech Group",
    apply_url: "https://initech.example/careers?gh_jid=4012345678" })]);
  assert.equal((await byExt("r-gh")).closed_reason, "duplicate");
  assert.ok((await byExt("r-gh")).duplicate_match.reasons.includes("same_employer_job_id"));

  // Meta's alias Facebook: same employer, same reference number in the advert.
  await upsert(adzuna, [job({ source_job_id: "a-ref", title: "Partner Operations Analyst", company: "Meta",
    description: "Join our partnerships team. Job ID: R-998877.", apply_url: "https://metacareers.example/jobs/1" })]);
  await upsert(reed, [job({ source_job_id: "r-ref", title: "Partnerships Analyst", company: "Facebook",
    description: "Partnerships role. Job ID: R-998877. Apply today.", apply_url: "https://reed.example/jobs/9" })]);
  const m = (await byExt("r-ref")).duplicate_match;
  assert.equal(m.certainty, "certain");
  assert.ok(m.reasons.includes("same_reference_number") && m.reasons.includes("same_employer"));

  // The same reference number at a different employer is not a match.
  await upsert(reed, [job({ source_job_id: "r-ref-other", title: "Operations Analyst", company: "Globex",
    description: "Job ID: R-998877.", apply_url: "https://reed.example/jobs/10" })]);
  assert.equal((await byExt("r-ref-other")).status, "pending");
  assert.equal((await byExt("r-ref-other")).possible_duplicate_of, null);
});

test("similar roles at the same employer are flagged for review and shown side by side", async () => {
  const desc = "You will help teams adopt automation tools, map processes, build workflows in Power Automate and train colleagues across finance and operations.";
  await upsert(adzuna, [job({ source_job_id: "a-sim", title: "Process Automation Analyst", company: "Umbrella plc",
    description: desc, location: "London", region: "london" })]);
  await upsert(reed, [job({ source_job_id: "r-sim", title: "Process Automation Analyst - Finance", company: "Umbrella",
    description: desc + " Hybrid working.", location: "London", region: "london" })]);
  const flagged = await byExt("r-sim"), orig = await byExt("a-sim");
  assert.equal(flagged.status, "pending", "uncertain matches still go to review");
  assert.ok(flagged.review_flags.includes("possible_duplicate"));
  assert.equal(flagged.possible_duplicate_of, orig.id);
  assert.equal(flagged.duplicate_match.certainty, "possible");

  // Same employer and title in another region: a different role, not flagged.
  await upsert(reed, [job({ source_job_id: "r-sim-mcr", title: "Process Automation Analyst", company: "Umbrella",
    description: "Manchester office role.", location: "Manchester", region: "north_west" })]);
  assert.equal((await byExt("r-sim-mcr")).possible_duplicate_of, null);

  const d = (await admin(() => db.query("select public.admin_duplicate_details($1) as d", [flagged.id]))).rows[0].d;
  assert.equal(d.job.id, flagged.id);
  assert.equal(d.existing.id, orig.id);
  assert.equal(d.existing.source, "Adzuna");
  assert.ok(d.match.reasons.includes("similar_description"));
  await rejects(fellow(() => db.query("select public.admin_duplicate_details($1)", [flagged.id])), /Administrator access required/);
});

test("admins confirm or dismiss a possible duplicate", async () => {
  const flagged = await byExt("r-sim");
  await rejects(fellow(() => db.query("select public.admin_resolve_duplicate($1, true)", [flagged.id])), /Administrator access required/);
  await rejects(anon(() => db.query("select public.admin_resolve_duplicate($1, true)", [flagged.id])), /permission denied/);

  await admin(() => db.query("select * from public.admin_resolve_duplicate($1, false, 'Different team')", [flagged.id]));
  let j = await byExt("r-sim");
  assert.equal(j.possible_duplicate_of, null);
  assert.ok(!j.review_flags.includes("possible_duplicate"));
  assert.ok(j.duplicate_match.dismissed_at);
  // Rediscovery does not flag the dismissed pair again.
  await upsert(reed, [job({ source_job_id: "r-sim", title: "Process Automation Analyst - Finance", company: "Umbrella",
    location: "London", region: "london" })]);
  j = await byExt("r-sim");
  assert.equal(j.possible_duplicate_of, null);
  assert.ok(!j.review_flags.includes("possible_duplicate"));
  await rejects(admin(() => db.query("select * from public.admin_resolve_duplicate($1, true)", [j.id])), /not flagged/);

  // Confirm another one as a duplicate: rejected, linked and hidden, with an event.
  await upsert(adzuna, [job({ source_job_id: "a-sim2", title: "Process Automation Analyst - Finance Team", company: "Umbrella",
    description: "You will help teams adopt automation tools, map processes, build workflows in Power Automate and train colleagues across finance and operations.",
    location: "London", region: "london" })]);
  const second = await byExt("a-sim2");
  assert.ok(second.possible_duplicate_of);
  await admin(() => db.query("select * from public.admin_resolve_duplicate($1, true, null)", [second.id]));
  const after = await byExt("a-sim2");
  assert.equal(after.status, "rejected");
  assert.equal(after.closed_reason, "duplicate");
  assert.ok(after.hidden_at);
  const ev = (await db.query("select action, note from public.job_events where job_id = $1 order by created_at desc limit 1", [second.id])).rows[0];
  assert.deepEqual(ev, { action: "rejected", note: "Duplicate of an existing role" });
});

test("extracted details are stored, refreshed, locked by admin edits and shown to Fellows", async () => {
  await upsert(adzuna, [job({
    source_job_id: "a-pay", title: "Automation Consultant", company: "Day Rate Co", salary: "£600 per day",
    experience_min_years: 3, experience_max_years: null, qualifications: ["PRINCE2"], languages: ["Welsh"],
    working_hours: "full_time", employment_basis: "contract",
    pay_min: 600, pay_max: null, pay_currency: "GBP", pay_period: "day",
    review_flags: ["unknown_deadline", "pay_period_inferred"],
    fit_score: 72, fit_breakdown: { role_match: 25, level: 20, barriers: -5 },
  })]);
  let j = await byExt("a-pay");
  assert.deepEqual(j.fit_breakdown, { role_match: 25, level: 20, barriers: -5 });
  assert.deepEqual([j.experience_min_years, j.qualifications, j.languages, j.working_hours, j.employment_basis],
    [3, ["PRINCE2"], ["Welsh"], "full_time", "contract"]);
  assert.deepEqual([Number(j.pay_min), j.pay_currency, j.pay_period], [600, "GBP", "day"]);

  // Rediscovery refreshes them...
  await upsert(adzuna, [job({ source_job_id: "a-pay", title: "Automation Consultant", company: "Day Rate Co",
    salary: "£650 per day", pay_min: 650, pay_currency: "GBP", pay_period: "day", qualifications: [], languages: ["Welsh"],
    review_flags: ["unknown_deadline", "pay_period_inferred"] })]);
  j = await byExt("a-pay");
  assert.equal(Number(j.pay_min), 650);
  assert.deepEqual(j.qualifications, []);

  // ...until an admin corrects them; then the edit is kept and the pay flag is cleared.
  await admin(() => db.query("select * from public.admin_update_job($1, $2)", [j.id, JSON.stringify({
    pay_min: 600, pay_max: 650, pay_period: "day", qualifications: ["PRINCE2", " "], experience_min_years: 2 })]));
  await rejects(admin(() => db.query("select * from public.admin_update_job($1, $2)", [j.id, JSON.stringify({ pay_period: "fortnight" })])),
    /Pay period must be/);
  await upsert(adzuna, [job({ source_job_id: "a-pay", title: "Automation Consultant", company: "Day Rate Co",
    pay_min: 999, pay_currency: "GBP", pay_period: "day", qualifications: ["PMP"], experience_min_years: 5,
    review_flags: ["unknown_deadline", "pay_period_inferred"] })]);
  j = await byExt("a-pay");
  assert.deepEqual([Number(j.pay_min), Number(j.pay_max), j.qualifications, j.experience_min_years], [600, 650, ["PRINCE2"], 2]);
  assert.ok(!j.review_flags.includes("pay_period_inferred"));

  // Fellows see the public details, never the internal match data.
  await admin(() => db.query("select public.admin_approve_job($1, '{}'::jsonb, null)", [j.id]));
  const row = (await fellow(() => db.query("select * from public.fellow_jobs where id = $1", [j.id]))).rows[0];
  for (const col of ["experience_min_years", "qualifications", "languages", "working_hours", "employment_basis",
    "pay_min", "pay_max", "pay_currency", "pay_period"]) assert.ok(col in row, `${col} is shown to Fellows`);
  for (const col of ["duplicate_match", "possible_duplicate_of", "external_refs", "canonical_apply_url", "fit_score", "fit_breakdown",
    "review_flags", "status"]) assert.ok(!(col in row), `${col} must not be exposed`);
  assert.equal(row.pay_period, "day");
});

test("helpers are internal", async () => {
  for (const sql of ["select public._match_duplicate(gen_random_uuid())", "select public.canonical_job_url('https://x.example')",
    "select public._employer_key('Meta')"]) {
    await rejects(fellow(() => db.query(sql)), /permission denied/);
    await rejects(anon(() => db.query(sql)), /permission denied/);
  }
});
