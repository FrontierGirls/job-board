// Security, moderation and ingestion tests for the shared backend.
// Maps to the acceptance criteria in the requirements workbook:
//   Security tests, Moderation, Automation and recovery, FR03, FR05, FR06, FR08, FR15, FR16.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createDb, createUser, as, rejects, job, FULL_CHECKLIST } from "./harness.mjs";

let db, adminId, fellowId, disabledId, adzunaId, greenhouseId, runId;

const sourceId = async (key) => (await db.query("select id from public.sources where key = $1", [key])).rows[0].id;
const jobByExt = async (src, ext) =>
  (await db.query("select * from public.jobs where source_id = $1 and source_job_id = $2", [src, ext])).rows[0];
const svc = (fn) => as(db, "service_role", null, fn);
const admin = (fn) => as(db, "authenticated", adminId, fn);
const fellow = (fn) => as(db, "authenticated", fellowId, fn);
const anon = (fn) => as(db, "anon", null, fn);

before(async () => {
  db = await createDb();
  adminId = await createUser(db, "demola@example.org", { role: "admin", fullName: "Demola" });
  fellowId = await createUser(db, "fellow@example.org");
  disabledId = await createUser(db, "former@example.org", { status: "disabled" });
  adzunaId = await sourceId("adzuna");
  // An employer board source, enabled for the tests.
  await db.query(`insert into public.sources (key, name, connector, config, enabled, terms_status)
                  values ('acme', 'Acme', 'greenhouse', '{"board_token":"acme"}', true, 'permitted')`);
  greenhouseId = await sourceId("acme");
  const { rows } = await svc(() => db.query("select (public.ingest_start_run(null, 'manual', null)).id"));
  runId = rows[0].id;
});

test("new auth users get a fellow profile; roles are not taken from user metadata", async () => {
  const { rows } = await db.query(
    `insert into auth.users (email, raw_user_meta_data) values ('sneaky@example.org', '{"role":"admin"}') returning id`);
  const p = (await db.query("select role, status from public.profiles where id = $1", [rows[0].id])).rows[0];
  assert.equal(p.role, "fellow");
  assert.equal(p.status, "active");
});

test("ingestion inserts new jobs as pending and never publishes", async () => {
  const res = await svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3) as r",
    [runId, adzunaId, JSON.stringify([job(), job({ source_job_id: "job-2", title: "Data Analyst", company: "Beta" })])]));
  assert.equal(res.rows[0].r.new, 2);
  const j = await jobByExt(adzunaId, "job-1");
  assert.equal(j.status, "pending");
  const ev = await db.query("select action, actor_id from public.job_events where job_id = $1", [j.id]);
  assert.deepEqual(ev.rows.map((r) => r.action), ["discovered"]);
  assert.equal(ev.rows[0].actor_id, null);
});

test("repeat ingestion creates no duplicates and flags cross-source duplicates without merging", async () => {
  const again = await svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3) as r",
    [runId, adzunaId, JSON.stringify([job()])]));
  assert.equal(again.rows[0].r.new, 0);
  assert.equal(again.rows[0].r.updated, 1);
  const count = await db.query("select count(*)::int as n from public.jobs where source_id = $1", [adzunaId]);
  assert.equal(count.rows[0].n, 2);

  // Same company + title on the employer's own board: kept separate, flagged.
  await svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3)",
    [runId, greenhouseId, JSON.stringify([job({ source_job_id: "gh-1", company: "ACME Limited" })])]));
  const gh = await jobByExt(greenhouseId, "gh-1");
  const az = await jobByExt(adzunaId, "job-1");
  assert.equal(gh.possible_duplicate_of, az.id);
  assert.ok(gh.review_flags.includes("possible_duplicate"));
  assert.notEqual(gh.id, az.id);
});

test("a bad row does not fail the batch", async () => {
  const res = await svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3) as r",
    [runId, adzunaId, JSON.stringify([job({ source_job_id: "bad", apply_url: "javascript:alert(1)" }),
                                       job({ source_job_id: "job-3", title: "Project Coordinator", company: "Gamma" })])]));
  assert.equal(res.rows[0].r.errors, 1);
  assert.equal(res.rows[0].r.new, 1);
});

test("anonymous users cannot read anything", async () => {
  await rejects(anon(() => db.query("select * from public.fellow_jobs")), /permission denied/);
  await rejects(anon(() => db.query("select * from public.jobs")), /permission denied/);
  await rejects(anon(() => db.query("select * from public.profiles")), /permission denied/);
  await rejects(anon(() => db.query("select public.get_job_filter_options()")), /permission denied/);
  await rejects(anon(() => db.query("select public.admin_dashboard_summary()")), /permission denied/);
});

test("fellows cannot see pending jobs, private tables or admin/ingestion functions", async () => {
  const view = await fellow(() => db.query("select * from public.fellow_jobs"));
  assert.equal(view.rows.length, 0);
  for (const table of ["jobs", "sources", "discovery_runs", "job_events", "app_settings", "role_families"]) {
    const r = await fellow(() => db.query(`select * from public.${table}`));
    assert.equal(r.rows.length, 0, `fellow should see no rows in ${table}`);
  }
  const az = await jobByExt(adzunaId, "job-1");
  await rejects(fellow(() => db.query("select public.admin_approve_job($1, $2)", [az.id, FULL_CHECKLIST])),
    /Administrator access required/);
  await rejects(fellow(() => db.query("select public.admin_set_user_role($1, 'admin')", [fellowId])),
    /Administrator access required/);
  await rejects(fellow(() => db.query("select public.ingest_upsert_jobs($1, $2, '[]')", [runId, adzunaId])),
    /permission denied/);
  // Priority employers (20261216000500/0600): admin functions check the role, ingestion ones are service-role only.
  await rejects(fellow(() => db.query("select public.admin_delete_priority_employer(gen_random_uuid())")),
    /Administrator access required/);
  await rejects(fellow(() => db.query("select public.admin_upsert_priority_employer('{\"name\":\"X\"}')")),
    /Administrator access required/);
  await rejects(fellow(() => db.query("select public.ingest_record_priority_results(null, '[]')")), /permission denied/);
  await rejects(fellow(() => db.query("select public.ingest_api_usage('adzuna')")), /permission denied/);
  // Closed-role deletion (0700) is admin-only; saved roles and the account name (0800) are for signed-in
  // members only and never callable anonymously.
  await rejects(fellow(() => db.query("select public.admin_delete_jobs(array[gen_random_uuid()])")),
    /Administrator access required/);
  for (const call of ["fellow_save_job(gen_random_uuid())", "fellow_unsave_job(gen_random_uuid())",
    "fellow_my_saved_jobs()", "update_my_profile('x')"]) {
    await rejects(anon(() => db.query(`select public.${call}`)), /permission denied/);
  }
  // Duplicates (20261217000100) and insights/reports (20261217000200): admin functions check the role;
  // Fellow functions need a signed-in member; internal helpers are callable by nobody in the browser.
  for (const call of ["admin_duplicate_details(gen_random_uuid())", "admin_resolve_duplicate(gen_random_uuid(), true)",
    "admin_list_reports()", "admin_resolve_reports(gen_random_uuid(), 'fixed')", "admin_insights()",
    "admin_activity_log()", "admin_system_health()", "admin_list_interviews()"]) {
    await rejects(fellow(() => db.query(`select public.${call}`)), /Administrator access required/);
    await rejects(anon(() => db.query(`select public.${call}`)), /permission denied/);
  }
  for (const call of ["fellow_set_application_status(gen_random_uuid(), 'offer')", "fellow_report_job(gen_random_uuid(), 'other')",
    "fellow_set_preferences('{}', '{}', '{}')", "fellow_rate_job(gen_random_uuid(), 'good_fit')"]) {
    await rejects(anon(() => db.query(`select public.${call}`)), /permission denied/);
  }
  for (const call of ["_match_duplicate(gen_random_uuid())", "_employer_key('x')", "fellow_jobs_admin_count()",
    "canonical_job_url('https://x.example')", "job_external_refs('a', 'b', 'c')"]) {
    await rejects(fellow(() => db.query(`select public.${call}`)), /permission denied/);
  }
  for (const table of ["job_reports", "fellow_preferences", "job_feedback"]) {
    await rejects(fellow(() => db.query(`insert into public.${table} (user_id) values ($1)`, [fellowId])), /permission denied/);
    await rejects(anon(() => db.query(`select * from public.${table}`)), /permission denied/);
  }
  await rejects(fellow(() => db.query("update public.profiles set role = 'admin' where id = $1", [fellowId])),
    /permission denied/);
  await rejects(fellow(() => db.query("update public.jobs set status = 'published'")), /permission denied/);
  await rejects(fellow(() => db.query("insert into public.jobs (source_id, source_job_id, title, apply_url) values ($1, 'x', 'x', 'https://x')", [adzunaId])),
    /permission denied/);
  const profiles = await fellow(() => db.query("select id from public.profiles"));
  assert.deepEqual(profiles.rows.map((r) => r.id), [fellowId], "fellow sees only their own profile");
});

test("approval requires a complete checklist and a note for uncertain items", async () => {
  const az = await jobByExt(adzunaId, "job-1");
  await rejects(admin(() => db.query("select public.admin_approve_job($1, $2)", [az.id, { employer_legitimate: "yes" }])),
    /must be answered yes or uncertain/);
  await rejects(admin(() => db.query("select public.admin_approve_job($1, $2)",
    [az.id, { ...FULL_CHECKLIST, deadline_valid: "no" }])), /must be answered yes or uncertain/);
  await rejects(admin(() => db.query("select public.admin_approve_job($1, $2)",
    [az.id, { ...FULL_CHECKLIST, deadline_valid: "uncertain" }])), /Add a note/);

  const ok = await admin(() => db.query("select * from public.admin_approve_job($1, $2, $3)",
    [az.id, { ...FULL_CHECKLIST, deadline_valid: "uncertain" }, "No closing date on the advert; checked 14 Dec"]));
  assert.equal(ok.rows[0].status, "published");
  assert.equal(ok.rows[0].verification_status, "uncertain");
  assert.equal(ok.rows[0].reviewed_by, adminId);
});

test("one-click approval: admin publishes with no checklist; fellows still cannot", async () => {
  await svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3)",
    [runId, adzunaId, JSON.stringify([job({ source_job_id: "one-click-1", title: "AI Adoption Analyst" })])]));
  const j = await jobByExt(adzunaId, "one-click-1");
  assert.equal(j.status, "pending");
  await rejects(fellow(() => db.query("select public.admin_approve_job($1, '{}'::jsonb)", [j.id])), /admin/i);
  const ok = (await admin(() => db.query("select * from public.admin_approve_job($1, '{}'::jsonb)", [j.id]))).rows[0];
  assert.equal(ok.status, "published");
  assert.equal(ok.verification_status, "verified");
  assert.equal(ok.verification.method, "admin_approval");
  assert.equal(ok.reviewed_by, adminId);
  const ev = (await db.query("select action, actor_id from public.job_events where job_id = $1 order by id desc limit 1", [j.id])).rows[0];
  assert.equal(ev.action, "approved"); assert.equal(ev.actor_id, adminId);
  await rejects(admin(() => db.query("select public.admin_approve_job($1, null)", [j.id])), /already published/);
  // Leave the shared test data as later tests expect it.
  await admin(() => db.query("select public.admin_archive_job($1)", [j.id]));
  await db.query("delete from public.jobs where id = $1", [j.id]);
});

test("manual roles are dated when an admin adds them; discovered roles keep the source date", async () => {
  const created = (await admin(() => db.query(
    "select * from public.admin_create_job($1::jsonb)",
    [JSON.stringify({ title: "Manual Date Test", apply_url: "https://x.example/manual-date", posted_at: "2020-01-01" })]))).rows[0];
  assert.ok(created.posted_at, "manual role has a posted date");
  assert.ok(Math.abs(new Date(created.posted_at) - new Date(created.created_at)) < 1000, "posted = added");
  assert.ok(!created.review_flags.includes("unknown_posting_date"));
  await db.query("delete from public.jobs where id = $1", [created.id]);
  // Discovered roles: unknown source date stays NULL (never invented).
  await svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3)",
    [runId, adzunaId, JSON.stringify([job({ source_job_id: "no-date-1", posted_at: null })])]));
  const d = await jobByExt(adzunaId, "no-date-1");
  assert.equal(d.posted_at, null);
  await db.query("delete from public.jobs where id = $1", [d.id]);
});

test("published jobs appear for fellows with public columns only", async () => {
  const view = await fellow(() => db.query("select * from public.fellow_jobs"));
  assert.equal(view.rows.length, 1);
  const cols = Object.keys(view.rows[0]);
  for (const hidden of ["fit_score", "review_flags", "verification", "internal_notes", "raw", "status", "locked_fields"]) {
    assert.ok(!cols.includes(hidden), `${hidden} must not be exposed`);
  }
  assert.equal(view.rows[0].source_attribution, "Jobs by Adzuna");
  const opts = await fellow(() => db.query("select public.get_job_filter_options() as o"));
  assert.deepEqual(opts.rows[0].o.role_families, ["Business Analysis"]);
});

test("disabled users see nothing", async () => {
  const view = await as(db, "authenticated", disabledId, () => db.query("select * from public.fellow_jobs"));
  assert.equal(view.rows.length, 0);
});

test("rediscovery keeps admin decisions and admin edits", async () => {
  const az = await jobByExt(adzunaId, "job-1");
  await admin(() => db.query("select public.admin_update_job($1, $2)",
    [az.id, { title: "Business Analyst (AI Adoption)", deadline: "2099-01-31" }]));
  await svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3)",
    [runId, adzunaId, JSON.stringify([job({ title: "Business Analyst II", description: "Updated text", deadline: "2099-02-28" })])]));
  const after = await jobByExt(adzunaId, "job-1");
  assert.equal(after.status, "published", "still published");
  assert.equal(after.title, "Business Analyst (AI Adoption)", "admin title kept");
  assert.equal(after.deadline.toISOString().slice(0, 10), "2099-01-31", "admin deadline kept");
  assert.equal(after.description, "Updated text", "unlocked fields refresh from source");
  assert.ok(!after.review_flags.includes("unknown_deadline"), "flag resolved by admin edit stays cleared");
  const edits = await db.query("select details from public.job_events where job_id = $1 and action = 'edited'", [az.id]);
  assert.equal(edits.rows.length, 1);
  assert.ok(edits.rows[0].details.changes.title);

  // Rejected jobs stay rejected on rediscovery.
  const beta = await jobByExt(adzunaId, "job-2");
  await admin(() => db.query("select public.admin_reject_job($1, 'Senior role')", [beta.id]));
  await svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3)",
    [runId, adzunaId, JSON.stringify([job({ source_job_id: "job-2", title: "Data Analyst", company: "Beta" })])]));
  assert.equal((await jobByExt(adzunaId, "job-2")).status, "rejected");
});

test("admins cannot edit protected fields and the edit API validates input", async () => {
  const az = await jobByExt(adzunaId, "job-1");
  await rejects(admin(() => db.query("select public.admin_update_job($1, $2)", [az.id, { status: "published" }])),
    /cannot be edited: status/);
  await rejects(admin(() => db.query("select public.admin_update_job($1, $2)", [az.id, { apply_url: "ftp://x" }])),
    /must start with http/);
  await rejects(admin(() => db.query("select public.admin_update_job($1, $2)", [az.id, { title: "  " }])),
    /Title cannot be empty/);
});

test("archive hides a job; restore sends it back to pending", async () => {
  const az = await jobByExt(adzunaId, "job-1");
  await admin(() => db.query("select public.admin_archive_job($1, 'Filled')", [az.id]));
  assert.equal((await fellow(() => db.query("select * from public.fellow_jobs"))).rows.length, 0);
  await admin(() => db.query("select public.admin_restore_job($1)", [az.id]));
  assert.equal((await jobByExt(adzunaId, "job-1")).status, "pending");
  await admin(() => db.query("select public.admin_approve_job($1, $2)", [az.id, FULL_CHECKLIST]));
  assert.equal((await fellow(() => db.query("select * from public.fellow_jobs"))).rows.length, 1);
});

test("manual jobs enter the pending queue", async () => {
  const r = await admin(() => db.query("select * from public.admin_create_job($1)",
    [{ title: "AI Fellow", company: "Partner Org", apply_url: "https://partner.example/apply", region: "london", deadline: "2099-03-01" }]));
  assert.equal(r.rows[0].status, "pending");
  assert.equal(r.rows[0].is_manual, true);
  // Since migration 20261216000100 a manual role is dated by when it was added.
  assert.ok(!r.rows[0].review_flags.includes("unknown_posting_date"));
  assert.ok(r.rows[0].posted_at);
  assert.ok(!r.rows[0].review_flags.includes("unknown_deadline"));
  await rejects(admin(() => db.query("select public.admin_create_job($1)", [{ title: "No link" }])), /application link/);
});

test("expiry: past deadlines expire; fellows never see past-deadline jobs", async () => {
  await svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3)",
    [runId, adzunaId, JSON.stringify([job({ source_job_id: "old", title: "Automation Specialist", company: "Delta", deadline: "2020-01-01" })])]));
  const old = await jobByExt(adzunaId, "old");
  const n = await svc(() => db.query("select public.ingest_expire_past_deadlines() as n"));
  assert.ok(n.rows[0].n >= 1);
  const after = await jobByExt(adzunaId, "old");
  assert.equal(after.status, "expired");
  assert.equal(after.closed_reason, "deadline_passed");
  await rejects(admin(() => db.query("select public.admin_approve_job($1, $2)", [old.id, FULL_CHECKLIST])), /closing date has passed/);
});

test("expiry: complete boards expire after consecutive misses; empty or partial listings never expire", async () => {
  const gh = await jobByExt(greenhouseId, "gh-1");
  await admin(() => db.query("select public.admin_approve_job($1, $2)", [gh.id, FULL_CHECKLIST]));

  // Empty listing (e.g. wrong board token returning []): nothing happens.
  const empty = await svc(() => db.query("select public.ingest_reconcile_listing($1, $2, '{}', true) as r", [runId, greenhouseId]));
  assert.equal(empty.rows[0].r.expired, 0);

  // Search-style (incomplete) listing without the job: nothing happens.
  const run2 = (await svc(() => db.query("select (public.ingest_start_run(null, 'manual')).id"))).rows[0].id;
  await svc(() => db.query("select public.ingest_reconcile_listing($1, $2, $3, false)", [run2, greenhouseId, ["other"]]));
  assert.equal((await jobByExt(greenhouseId, "gh-1")).status, "published");

  // Complete listing without the job: first miss keeps it, second expires it.
  await svc(() => db.query("select public.ingest_reconcile_listing($1, $2, $3, true)", [run2, greenhouseId, ["other"]]));
  assert.equal((await jobByExt(greenhouseId, "gh-1")).status, "published");
  const run3 = (await svc(() => db.query("select (public.ingest_start_run(null, 'manual')).id"))).rows[0].id;
  const r = await svc(() => db.query("select public.ingest_reconcile_listing($1, $2, $3, true) as r", [run3, greenhouseId, ["other"]]));
  assert.equal(r.rows[0].r.expired, 1);
  assert.equal((await jobByExt(greenhouseId, "gh-1")).closed_reason, "missing_from_source");

  // Listed again later: goes back to review rather than straight back to the board.
  await svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3)",
    [run3, greenhouseId, JSON.stringify([job({ source_job_id: "gh-1", company: "ACME Limited" })])]));
  assert.equal((await jobByExt(greenhouseId, "gh-1")).status, "pending");
});

test("link checks only expire on a definite 404/410", async () => {
  await svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3)",
    [runId, adzunaId, JSON.stringify([job({ source_job_id: "lnk", title: "PMO Analyst", company: "Epsilon" })])]));
  const j = await jobByExt(adzunaId, "lnk");
  const e1 = await svc(() => db.query("select public.ingest_record_link_check($1, 'error', 503, true) as s", [j.id]));
  assert.equal(e1.rows[0].s, "pending");
  const e2 = await svc(() => db.query("select public.ingest_record_link_check($1, 'broken', 403, true) as s", [j.id]));
  assert.equal(e2.rows[0].s, "pending");
  const e3 = await svc(() => db.query("select public.ingest_record_link_check($1, 'broken', 404, false) as s", [j.id]));
  assert.equal(e3.rows[0].s, "pending", "not expired when the caller does not ask");
  const e4 = await svc(() => db.query("select public.ingest_record_link_check($1, 'broken', 404, true) as s", [j.id]));
  assert.equal(e4.rows[0].s, "expired");
});

test("discovery runs: one at a time, stale runs recover, results recorded", async () => {
  // Finish the runs created by earlier tests.
  await db.query("update public.discovery_runs set status = 'completed' where status in ('queued','running')");
  const queued = await admin(() => db.query("select * from public.admin_request_discovery_run()"));
  assert.equal(queued.rows[0].status, "queued");
  await rejects(admin(() => db.query("select public.admin_request_discovery_run()")), /already queued or running/);
  await rejects(fellow(() => db.query("select public.admin_request_discovery_run()")), /Administrator access required/);

  const started = await svc(() => db.query("select * from public.ingest_start_run($1, 'admin', 'https://github.com/x/actions/runs/1')", [queued.rows[0].id]));
  assert.equal(started.rows[0].id, queued.rows[0].id);
  assert.equal(started.rows[0].status, "running");
  await svc(() => db.query("select public.ingest_record_source_result($1, $2, 'failed', '{}', 'HTTP 500')", [started.rows[0].id, adzunaId]));
  const fin = await svc(() => db.query("select * from public.ingest_finish_run($1, 'partial_failure', '{\"new\": 3}')", [started.rows[0].id]));
  assert.equal(fin.rows[0].status, "partial_failure");
  const src = (await db.query("select last_run_status, last_error from public.sources where id = $1", [adzunaId])).rows[0];
  assert.equal(src.last_run_status, "failed");

  // A run stuck in "running" for over an hour is failed automatically, so a new one can start.
  const stuck = await admin(() => db.query("select (public.admin_request_discovery_run()).id"));
  await db.query("update public.discovery_runs set requested_at = now() - interval '2 hours' where id = $1", [stuck.rows[0].id]);
  const next = await admin(() => db.query("select (public.admin_request_discovery_run()).id"));
  assert.notEqual(next.rows[0].id, stuck.rows[0].id);
  const old = (await db.query("select status from public.discovery_runs where id = $1", [stuck.rows[0].id])).rows[0];
  assert.equal(old.status, "failed");

  // A scheduled run with no id claims the queued admin request.
  const claimed = await svc(() => db.query("select (public.ingest_start_run(null, 'schedule')).id"));
  assert.equal(claimed.rows[0].id, next.rows[0].id);
});

test("sources: enabling needs a supported connector, valid config and confirmed terms", async () => {
  const linkedin = await sourceId("linkedin");
  await rejects(admin(() => db.query("select public.admin_set_source_enabled($1, true, true)", [linkedin])), /catalogue candidate/);
  const remotive = await sourceId("remotive");
  await rejects(admin(() => db.query("select public.admin_set_source_enabled($1, true, false)", [remotive])), /Confirm you have checked/);
  const ok = await admin(() => db.query("select * from public.admin_set_source_enabled($1, true, true)", [remotive]));
  assert.equal(ok.rows[0].enabled, true);
  assert.equal(ok.rows[0].terms_status, "permitted");
  assert.equal(ok.rows[0].terms_checked_by, adminId);

  await rejects(admin(() => db.query("select public.admin_upsert_source($1)",
    [{ key: "beta", name: "Beta", connector: "lever", config: {} }])), /need a company/);
  const created = await admin(() => db.query("select * from public.admin_upsert_source($1)",
    [{ key: "beta", name: "Beta", connector: "lever", config: { company: "beta" } }]));
  assert.equal(created.rows[0].enabled, false);
  await rejects(fellow(() => db.query("select public.admin_upsert_source($1)",
    [{ key: "evil", name: "Evil", connector: "lever", config: { company: "x" } }])), /Administrator access required/);
});

test("users: last admin is protected; admins cannot disable themselves", async () => {
  await rejects(admin(() => db.query("select public.admin_set_user_role($1, 'fellow')", [adminId])), /last active administrator/);
  await rejects(admin(() => db.query("select public.admin_set_user_status($1, 'disabled')", [adminId])), /your own account/);
  const r = await admin(() => db.query("select (public.admin_set_user_role($1, 'admin')).role", [fellowId]));
  assert.equal(r.rows[0].role, "admin");
  await admin(() => db.query("select public.admin_set_user_role($1, 'fellow')", [fellowId]));
});

test("settings are validated", async () => {
  await rejects(admin(() => db.query("select public.admin_update_setting('freshness_days', '500')")), /out of the allowed range/);
  await rejects(admin(() => db.query("select public.admin_update_setting('nope', '1')")), /Unknown setting/);
  const r = await admin(() => db.query("select (public.admin_update_setting('freshness_days', '21')).value"));
  assert.equal(r.rows[0].value, 21);
});

test("weekly digest: admin only, newly published live roles, Fellow-safe columns, capped", async () => {
  await rejects(fellow(() => db.query("select * from public.admin_weekly_digest()")), /Administrator access required/);
  await rejects(anon(() => db.query("select * from public.admin_weekly_digest()")), /permission denied/);
  await rejects(admin(() => db.query("select * from public.admin_weekly_digest(null, 0)")), /between 1 and 50/);

  const digest = await admin(() => db.query("select * from public.admin_weekly_digest(null, 50)"));
  const expected = await db.query(`select id from public.jobs
    where status = 'published' and published_at >= now() - interval '7 days'
      and (deadline is null or deadline >= current_date)`);
  assert.ok(expected.rows.length >= 1, "fixture: earlier tests publish at least one job");
  assert.deepEqual(digest.rows.map((r) => r.id).sort(), expected.rows.map((r) => r.id).sort());
  for (const col of ["fit_score", "status", "review_flags", "verification", "internal_notes", "raw"]) {
    assert.ok(!(col in digest.rows[0]), `${col} must not be returned`);
  }

  const one = await admin(() => db.query("select * from public.admin_weekly_digest(null, 1)"));
  assert.equal(one.rows.length, 1);
  const future = await admin(() => db.query("select * from public.admin_weekly_digest(now() + interval '1 day', 10)"));
  assert.equal(future.rows.length, 0);
});

test("greenhouse research (16 Dec): 98+ boards, all off and unverified, no duplicates, safe to re-run", async () => {
  const q = "select key, enabled, terms_status, config, notes from public.sources where connector = 'greenhouse' and notes like 'Tested 16 Dec 2026%'";
  const boards = (await db.query(q)).rows;
  assert.ok(boards.length >= 110, `expected new + refreshed Greenhouse boards, got ${boards.length}`);
  for (const b of boards) {
    assert.equal(b.enabled, false, `${b.key} must start disabled`);
    assert.equal(b.terms_status, "unverified", `${b.key} must start unverified`);
    assert.ok(b.config.board_token, `${b.key} needs a board token`);
    assert.match(b.notes, /Terms not verified/);
  }
  const dupes = (await db.query(`select config ->> 'board_token' t, count(*)::int n from public.sources
    where connector = 'greenhouse' group by 1 having count(*) > 1`)).rows;
  assert.deepEqual(dupes, [], "no Greenhouse board token appears twice");
  // Employers already covered on another platform are not added again.
  assert.equal((await db.query("select count(*)::int n from public.sources where key = 'greenhouse-speechmatics'")).rows[0].n, 0);
  // Re-running the migration adds nothing.
  const { readFileSync } = await import("node:fs");
  const before = (await db.query("select count(*)::int n from public.sources")).rows[0].n;
  await db.exec(readFileSync(new URL("../migrations/20261216000200_greenhouse_employer_boards.sql", import.meta.url), "utf8"));
  assert.equal((await db.query("select count(*)::int n from public.sources")).rows[0].n, before);
});

test("employer board catalogue: boards start off and unverified; enabling still needs the terms check", async () => {
  const boards = (await db.query(
    "select key, connector, enabled, terms_status, config from public.sources where connector in ('greenhouse','lever','ashby','smartrecruiters') and (notes like 'Tested 15 Dec 2026%' or notes like 'Tested 16 Dec 2026%' or notes like 'Board exists%')",
  )).rows;
  assert.ok(boards.length >= 40, `expected the researched boards, got ${boards.length}`);
  for (const b of boards) {
    assert.equal(b.enabled, false, `${b.key} must start disabled`);
    assert.equal(b.terms_status, "unverified", `${b.key} must start unverified`);
    assert.ok(Object.keys(b.config).length >= 2, `${b.key} needs its board identifier`);
  }
  const monzo = (await db.query("select id from public.sources where key = 'greenhouse-monzo'")).rows[0].id;
  await rejects(admin(() => db.query("select public.admin_set_source_enabled($1, true, false)", [monzo])), /Confirm you have checked/);
  await rejects(fellow(() => db.query("select public.admin_set_source_enabled($1, true, true)", [monzo])), /admin/i);
  const on = await admin(() => db.query("select * from public.admin_set_source_enabled($1, true, true)", [monzo]));
  assert.equal(on.rows[0].enabled, true);
  assert.equal(on.rows[0].terms_status, "permitted");
  await admin(() => db.query("select public.admin_set_source_enabled($1, false)", [monzo]));
  // Catalogue entries got research notes but still cannot be enabled.
  const amazon = (await db.query("select id, notes from public.sources where key = 'amazon'")).rows[0];
  assert.match(amazon.notes, /robots\.txt/);
  await rejects(admin(() => db.query("select public.admin_set_source_enabled($1, true, true)", [amazon.id])), /catalogue candidate/);
});

test("platform switch: admins switch a whole platform on with one terms confirmation; restricted and broken boards stay off", async () => {
  await db.query(`insert into public.sources (key, name, connector, config, enabled, terms_status) values
    ('lever-pt-a', 'PT A', 'lever', '{"company":"pt-a"}', false, 'unverified'),
    ('lever-pt-b', 'PT B', 'lever', '{"company":"pt-b"}', false, 'restricted'),
    ('lever-pt-c', 'PT C', 'lever', '{}', false, 'unverified')`);
  const call = (who, on, confirmed) => who(() => db.query("select public.admin_set_platform_enabled('lever', $1, $2) as r", [on, confirmed]));
  await rejects(call(fellow, true, true), /Administrator access required/);
  await rejects(call(anon, true, true), /permission denied/);
  await rejects(call(admin, true, false), /Confirm you have checked/);
  await rejects(admin(() => db.query("select public.admin_set_platform_enabled('catalogue', true, true)")), /catalogue and manual/);
  await rejects(admin(() => db.query("select public.admin_set_platform_enabled('nosuch', true, true)")), /No sources use/);

  const before = (await db.query("select count(*)::int n from public.sources where connector <> 'lever' and enabled")).rows[0].n;
  const r = (await call(admin, true, true)).rows[0].r;
  const rows = Object.fromEntries((await db.query(
    "select key, enabled, terms_status, terms_checked_by from public.sources where key like 'lever-pt-%'")).rows.map((x) => [x.key, x]));
  assert.equal(rows["lever-pt-a"].enabled, true);
  assert.equal(rows["lever-pt-a"].terms_status, "permitted");
  assert.equal(rows["lever-pt-a"].terms_checked_by, adminId, "the confirming admin is recorded");
  assert.equal(rows["lever-pt-b"].enabled, false, "restricted boards are never switched on");
  assert.equal(rows["lever-pt-b"].terms_status, "restricted");
  assert.equal(rows["lever-pt-c"].enabled, false, "boards with incomplete config are skipped");
  assert.equal(rows["lever-pt-c"].terms_status, "unverified", "skipped boards keep their terms status");
  assert.deepEqual(r.skipped.map((x) => x.key).sort(), ["lever-pt-b", "lever-pt-c"]);
  assert.ok(r.changed >= 1);
  const after = (await db.query("select count(*)::int n from public.sources where connector <> 'lever' and enabled")).rows[0].n;
  assert.equal(after, before, "other platforms are untouched");

  const again = (await call(admin, true, true)).rows[0].r;
  assert.equal(again.changed, 0, "re-running changes nothing");
  const off = (await call(admin, false, false)).rows[0].r;
  assert.ok(off.changed >= 1);
  const stillOn = (await db.query("select count(*)::int n from public.sources where connector = 'lever' and enabled")).rows[0].n;
  assert.equal(stillOn, 0);
  const kept = (await db.query("select terms_status from public.sources where key = 'lever-pt-a'")).rows[0];
  assert.equal(kept.terms_status, "permitted", "switching off keeps the recorded terms check");
});

test("people list: admins only, invitation status from auth, no other auth data", async () => {
  await db.query("update auth.users set invited_at = now() where id = $1", [fellowId]);
  await db.query("update auth.users set invited_at = now() - interval '2 days', last_sign_in_at = now() where id = $1", [adminId]);
  await rejects(fellow(() => db.query("select * from public.admin_list_people()")), /admin/i);
  await rejects(anon(() => db.query("select * from public.admin_list_people()")), /permission denied|admin/i);
  const rows = (await admin(() => db.query("select * from public.admin_list_people()"))).rows;
  const byId = new Map(rows.map((r) => [r.id, r]));
  assert.equal(byId.get(fellowId).invitation, "invited");
  assert.equal(byId.get(adminId).invitation, "joined");
  assert.equal(byId.get(disabledId).invitation, "not_signed_in");
  assert.deepEqual(Object.keys(rows[0]).sort(),
    ["created_at", "email", "full_name", "id", "invitation", "invited_at", "last_sign_in_at", "role", "status"]);
  // Fellows still cannot read other profiles directly.
  const direct = (await fellow(() => db.query("select id from public.profiles"))).rows;
  assert.ok(direct.every((r) => r.id === fellowId));
});

test("eligibility settings: validated lists, never outside the UK, admins only", async () => {
  const get = async (k) => (await db.query("select value from public.app_settings where key = $1", [k])).rows[0].value;
  assert.deepEqual(await get("target_regions"), ["london", "north_west", "uk_remote"]);
  assert.equal((await get("opportunity_types")).length, 8);
  const set = (k, v) => admin(() => db.query("select * from public.admin_update_setting($1, $2::jsonb)", [k, JSON.stringify(v)]));
  await rejects(set("target_regions", ["london", "outside_uk"]), /cannot include: outside_uk/);
  await rejects(set("target_regions", []), /at least one/);
  await rejects(set("target_regions", "london"), /must be a list/);
  await rejects(set("opportunity_types", ["job", "volunteer"]), /cannot include: volunteer/);
  await rejects(fellow(() => db.query("select public.admin_update_setting('target_regions', '[\"london\"]'::jsonb)")), /admin/i);
  const saved = (await set("target_regions", ["uk_remote", "london", "london", "uk_other", "north_west"])).rows[0];
  assert.deepEqual(saved.value, ["london", "north_west", "uk_remote", "uk_other"]);
  await set("target_regions", ["london", "north_west", "uk_remote"]);
  // Existing settings unchanged in behaviour.
  await rejects(set("freshness_days", 500), /out of the allowed range/);
});

test("fellow_jobs: relevance rank orders by the hidden fit score without exposing it", async () => {
  const rows = (await fellow(() => db.query("select id, relevance_rank from public.fellow_jobs order by relevance_rank"))).rows;
  assert.ok(rows.length >= 1);
  assert.deepEqual(rows.map((r) => r.relevance_rank), rows.map((_, i) => i + 1));
  const scores = (await db.query("select id, fit_score from public.jobs where id = any($1)", [rows.map((r) => r.id)])).rows;
  const byId = new Map(scores.map((s) => [s.id, s.fit_score ?? -1]));
  for (let i = 1; i < rows.length; i++) assert.ok(byId.get(rows[i - 1].id) >= byId.get(rows[i].id));
  const cols = Object.keys((await fellow(() => db.query("select * from public.fellow_jobs limit 1"))).rows[0]);
  assert.ok(cols.includes("relevance_rank"));
  assert.ok(!cols.includes("fit_score"));
  assert.equal((await anon(() => db.query("select count(*)::int as n from public.fellow_jobs").catch(() => ({ rows: [{ n: 0 }] })))).rows[0].n, 0);
});

test("application tracking: Fellows mark and see only their own applications to live roles", async () => {
  const live = (await fellow(() => db.query("select id from public.fellow_jobs limit 1"))).rows[0].id;
  const pending = (await db.query("select id from public.jobs where status = 'pending' limit 1")).rows[0].id;
  const otherId = await createUser(db, "other.fellow@example.org");
  const other = (fn) => as(db, "authenticated", otherId, fn);
  const disabled = (fn) => as(db, "authenticated", disabledId, fn);

  await rejects(anon(() => db.query("select public.fellow_mark_applied($1)", [live])), /permission denied/);
  await rejects(disabled(() => db.query("select public.fellow_mark_applied($1)", [live])), /Sign in to track/);
  await rejects(fellow(() => db.query("select public.fellow_mark_applied($1)", [pending])), /no longer on the board/);
  await rejects(fellow(() => db.query("insert into public.job_applications (user_id, job_id) values ($1, $2)", [fellowId, live])),
    /permission denied/);

  await fellow(() => db.query("select public.fellow_mark_applied($1)", [live]));
  await fellow(() => db.query("select public.fellow_mark_applied($1)", [live])); // idempotent
  const mine = await fellow(() => db.query("select * from public.fellow_my_applications()"));
  assert.equal(mine.rows.length, 1);
  assert.equal(mine.rows[0].job_id, live);
  assert.equal(mine.rows[0].is_open, true);
  for (const col of ["fit_score", "status", "review_flags", "internal_notes"]) assert.ok(!(col in mine.rows[0]));

  // Nobody else sees it: not another Fellow, not an admin.
  assert.equal((await other(() => db.query("select * from public.fellow_my_applications()"))).rows.length, 0);
  assert.equal((await other(() => db.query("select * from public.job_applications"))).rows.length, 0);
  assert.equal((await admin(() => db.query("select * from public.job_applications"))).rows.length, 0);

  // A closed role stays in the list, marked not open.
  await db.query("update public.jobs set deadline = current_date - 1 where id = $1", [live]);
  const closed = await fellow(() => db.query("select is_open from public.fellow_my_applications()"));
  assert.equal(closed.rows[0].is_open, false);
  await db.query("update public.jobs set deadline = null where id = $1", [live]);

  await fellow(() => db.query("select public.fellow_unmark_applied($1)", [live]));
  assert.equal((await fellow(() => db.query("select * from public.fellow_my_applications()"))).rows.length, 0);
});

test("dashboard summary works for admins", async () => {
  const r = await admin(() => db.query("select public.admin_dashboard_summary() as s"));
  assert.ok(r.rows[0].s.jobs_by_status.published >= 1);
  assert.ok("last_run" in r.rows[0].s);
});
