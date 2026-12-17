// Fellow engagement and admin insights (20261217000200).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createDb, createUser, as, rejects, job } from "./harness.mjs";

let db, adminId, fellowId, otherId, disabledId, live, live2, pending, srcId, runId;
const svc = (fn) => as(db, "service_role", null, fn);
const admin = (fn) => as(db, "authenticated", adminId, fn);
const fellow = (fn) => as(db, "authenticated", fellowId, fn);
const other = (fn) => as(db, "authenticated", otherId, fn);
const disabled = (fn) => as(db, "authenticated", disabledId, fn);
const anon = (fn) => as(db, "anon", null, fn);

before(async () => {
  db = await createDb();
  adminId = await createUser(db, "admin@example.org", { role: "admin", fullName: "Demola Admin" });
  fellowId = await createUser(db, "fellow@example.org", { fullName: "Ada Fellow" });
  otherId = await createUser(db, "other@example.org");
  disabledId = await createUser(db, "off@example.org", { status: "disabled" });
  srcId = (await db.query("select id from public.sources where key = 'adzuna'")).rows[0].id;
  runId = (await svc(() => db.query("select (public.ingest_start_run(null, 'schedule', null)).id"))).rows[0].id;
  await svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3)", [runId, srcId, JSON.stringify([
    job({ source_job_id: "e-live", title: "Business Analyst", company: "Acme" }),
    job({ source_job_id: "e-live2", title: "Automation Specialist", company: "Globex", role_family: "Automation" }),
    job({ source_job_id: "e-pend", title: "AI Trainer", company: "Initech" }),
  ])]));
  const id = async (e) => (await db.query("select id from public.jobs where source_job_id = $1", [e])).rows[0].id;
  [live, live2, pending] = [await id("e-live"), await id("e-live2"), await id("e-pend")];
  await admin(async () => {
    await db.query("select public.admin_approve_job($1, '{}'::jsonb, null)", [live]);
    await db.query("select public.admin_approve_job($1, '{}'::jsonb, null)", [live2]);
  });
});

test("application journey: Applied, Interviewing, Offer, Unsuccessful on the Fellow's own applications", async () => {
  await rejects(fellow(() => db.query("select * from public.fellow_set_application_status($1, 'interviewing')", [live])),
    /Mark the role as applied first/);
  await fellow(() => db.query("select public.fellow_mark_applied($1)", [live]));
  let apps = (await fellow(() => db.query("select * from public.fellow_my_applications()"))).rows;
  assert.equal(apps[0].application_status, "applied");

  await rejects(fellow(() => db.query("select * from public.fellow_set_application_status($1, 'hired')", [live])), /Choose Applied/);
  await fellow(() => db.query("select * from public.fellow_set_application_status($1, 'interviewing')", [live]));
  // Admins can see who is interviewing (to support them); Fellows cannot.
  const interviews = (await admin(() => db.query("select public.admin_list_interviews() as l"))).rows[0].l;
  assert.equal(interviews.length, 1);
  assert.equal(interviews[0].user_id, fellowId);
  assert.equal(interviews[0].job_id, live);
  assert.ok(interviews[0].email && interviews[0].interviewing_at);
  await rejects(fellow(() => db.query("select public.admin_list_interviews()")), /Administrator access required/);
  await rejects(anon(() => db.query("select public.admin_list_interviews()")), /permission denied/);
  await fellow(() => db.query("select * from public.fellow_set_application_status($1, 'offer')", [live]));
  assert.equal((await admin(() => db.query("select public.admin_list_interviews() as l"))).rows[0].l.length, 0,
    "only current interviews are listed");
  apps = (await fellow(() => db.query("select * from public.fellow_my_applications()"))).rows;
  assert.equal(apps[0].application_status, "offer");
  const row = (await db.query("select * from public.job_applications where user_id = $1", [fellowId])).rows[0];
  assert.ok(row.interviewing_at && row.offer_at, "an interview stays recorded after an offer");

  // Another Fellow cannot change it, and browser roles cannot write the table.
  await rejects(other(() => db.query("select * from public.fellow_set_application_status($1, 'unsuccessful')", [live])),
    /Mark the role as applied first/);
  await rejects(fellow(() => db.query("update public.job_applications set status = 'offer'")), /permission denied/);
  await rejects(anon(() => db.query("select * from public.fellow_set_application_status($1, 'offer')", [live])), /permission denied/);
  await rejects(disabled(() => db.query("select * from public.fellow_my_applications()")), /Sign in/);
});

test("Fellows report broken or outdated roles; admins see counts and reasons, not reporters", async () => {
  await rejects(fellow(() => db.query("select * from public.fellow_report_job($1, 'broken_link')", [pending])), /no longer on the board/);
  await rejects(fellow(() => db.query("select * from public.fellow_report_job($1, 'spam')", [live])), /Choose what is wrong/);
  await rejects(anon(() => db.query("select * from public.fellow_report_job($1, 'broken_link')", [live])), /permission denied/);
  await fellow(() => db.query("select * from public.fellow_report_job($1, 'broken_link', 'Link 404s')", [live]));
  await fellow(() => db.query("select * from public.fellow_report_job($1, 'outdated', null)", [live])); // updates, not a second report
  await other(() => db.query("select * from public.fellow_report_job($1, 'broken_link', null)", [live]));
  assert.equal((await db.query("select count(*)::int n from public.job_reports where job_id = $1", [live])).rows[0].n, 2);
  assert.ok((await db.query("select review_flags from public.jobs where id = $1", [live])).rows[0].review_flags.includes("fellow_report"));

  // Each Fellow sees only their own report.
  assert.equal((await fellow(() => db.query("select * from public.job_reports"))).rows.length, 1);
  await rejects(fellow(() => db.query("select public.admin_list_reports()")), /Administrator access required/);

  const list = (await admin(() => db.query("select public.admin_list_reports() as r"))).rows[0].r;
  assert.equal(list.length, 1);
  assert.equal(list[0].open, 2);
  assert.deepEqual(list[0].reasons.sort(), ["broken_link", "outdated"]);
  assert.ok(!JSON.stringify(list).includes(fellowId) && !JSON.stringify(list).includes("fellow@example.org"));

  await rejects(admin(() => db.query("select public.admin_resolve_reports($1, 'whatever')", [live])), /Choose fixed/);
  const n = (await admin(() => db.query("select public.admin_resolve_reports($1, 'fixed', 'Link updated') as n", [live]))).rows[0].n;
  assert.equal(n, 2);
  assert.ok(!(await db.query("select review_flags from public.jobs where id = $1", [live])).rows[0].review_flags.includes("fellow_report"));
  assert.equal((await admin(() => db.query("select public.admin_list_reports() as r"))).rows[0].r.length, 0);
  assert.equal((await admin(() => db.query("select public.admin_list_reports(true) as r"))).rows[0].r[0].resolution, "fixed");
});

test("job preferences are the Fellow's own and validated", async () => {
  await fellow(() => db.query("select * from public.fellow_set_preferences($1, $2, $3)",
    [["Business Analysis", "Automation"], ["london", "uk_remote"], ["remote", "hybrid"]]));
  const mine = (await fellow(() => db.query("select * from public.fellow_preferences"))).rows;
  assert.equal(mine.length, 1);
  assert.deepEqual(mine[0].regions, ["london", "uk_remote"]);
  assert.equal((await other(() => db.query("select * from public.fellow_preferences"))).rows.length, 0);
  await rejects(fellow(() => db.query("select * from public.fellow_set_preferences($1, $2, $3)", [[], ["paris"], []])), /Unknown location/);
  await rejects(fellow(() => db.query("select * from public.fellow_set_preferences($1, $2, $3)", [[], [], ["moon"]])), /Unknown work arrangement/);
  await rejects(fellow(() => db.query("select * from public.fellow_set_preferences($1, $2, $3)", [["Astrology"], [], []])), /Unknown category/);
  await rejects(fellow(() => db.query("insert into public.fellow_preferences (user_id) values ($1)", [fellowId])), /permission denied/);
  await rejects(anon(() => db.query("select * from public.fellow_set_preferences('{}', '{}', '{}')")), /permission denied/);
  const opts = (await fellow(() => db.query("select public.fellow_preference_options() as o"))).rows[0].o;
  assert.ok(opts.role_families.includes("Business Analysis"));
  assert.deepEqual(opts.workplace_types, ["onsite", "hybrid", "remote"]);
  await rejects(disabled(() => db.query("select public.fellow_preference_options()")), /Sign in/);
  await rejects(anon(() => db.query("select public.fellow_preference_options()")), /permission denied/);
});

test("feedback on opportunity quality", async () => {
  await rejects(fellow(() => db.query("select * from public.fellow_rate_job($1, 'meh')", [live2])), /Choose good fit/);
  await rejects(fellow(() => db.query("select * from public.fellow_rate_job($1, 'good_fit')", [pending])), /no longer on the board/);
  await fellow(() => db.query("select * from public.fellow_rate_job($1, 'not_relevant', 'too_senior', 'Needs 5 years')", [live2]));
  await fellow(() => db.query("select * from public.fellow_rate_job($1, 'good_fit', 'too_senior', null)", [live]));
  const mine = (await fellow(() => db.query("select job_id, rating, reason from public.job_feedback order by rating"))).rows;
  assert.deepEqual(mine.map((r) => [r.rating, r.reason]), [["good_fit", null], ["not_relevant", "too_senior"]]);
  assert.equal((await other(() => db.query("select * from public.job_feedback"))).rows.length, 0);
  await rejects(anon(() => db.query("select * from public.fellow_rate_job($1, 'good_fit')", [live])), /permission denied/);
});

test("admin insights are aggregates for admins only", async () => {
  await fellow(() => db.query("select public.fellow_save_job($1)", [live2]));
  await rejects(fellow(() => db.query("select public.admin_insights()")), /Administrator access required/);
  await rejects(anon(() => db.query("select public.admin_insights()")), /permission denied/);
  await rejects(admin(() => db.query("select public.admin_insights(0)")), /Choose a period/);
  const i = (await admin(() => db.query("select public.admin_insights(30) as i"))).rows[0].i;
  assert.deepEqual(
    [i.totals.roles_discovered, i.totals.roles_approved, i.totals.live_now, i.totals.roles_saved,
     i.totals.applications_recorded, i.totals.interviews_secured, i.totals.offers],
    [3, 2, 2, 1, 1, 1, 1]);
  assert.equal(i.totals.feedback_good_fit, 1);
  assert.equal(i.not_relevant_reasons.too_senior, 1);
  assert.equal(i.weekly.length, 12);
  assert.ok(i.by_category.some((c) => c.category === "Automation" && c.saved === 1));
  assert.ok(!JSON.stringify(i).includes(fellowId), "no individual Fellow appears");
});

test("activity log shows who did what; system events only on request", async () => {
  await rejects(fellow(() => db.query("select * from public.admin_activity_log()")), /Administrator access required/);
  const human = (await admin(() => db.query("select * from public.admin_activity_log(50)"))).rows;
  assert.ok(human.length >= 2 && human.every((e) => e.actor_id));
  const approved = human.find((e) => e.action === "approved" && e.job_id === live);
  assert.equal(approved.actor_name, "Demola Admin");
  assert.equal(approved.job_title, "Business Analyst");
  const all = (await admin(() => db.query("select * from public.admin_activity_log(50, null, true)"))).rows;
  assert.ok(all.some((e) => e.action === "discovered" && e.actor_name === "Discovery"));
  const older = (await admin(() => db.query("select * from public.admin_activity_log(50, $1, true)", [all[0].created_at]))).rows;
  assert.ok(older.every((e) => new Date(e.created_at) < new Date(all[0].created_at)));
});

test("system health flags failed and missing scheduled discovery", async () => {
  await rejects(fellow(() => db.query("select public.admin_system_health()")), /Administrator access required/);
  // The scheduled run from before() is still running and recent: only "no completed scheduled run" is reported.
  let h = (await admin(() => db.query("select public.admin_system_health() as h"))).rows[0].h;
  assert.deepEqual(h.problems.map((p) => p.kind), ["schedule_missed"]);

  await svc(() => db.query("select public.ingest_finish_run($1, 'completed', '{}'::jsonb, null)", [runId]));
  h = (await admin(() => db.query("select public.admin_system_health() as h"))).rows[0].h;
  assert.equal(h.ok, true);

  const failed = (await svc(() => db.query("select (public.ingest_start_run(null, 'schedule', null)).id"))).rows[0].id;
  await svc(() => db.query("select public.ingest_finish_run($1, 'failed', '{}'::jsonb, 'Supabase timeout')", [failed]));
  h = (await admin(() => db.query("select public.admin_system_health() as h"))).rows[0].h;
  assert.equal(h.ok, false);
  assert.equal(h.problems[0].kind, "run_failed");
  assert.equal(h.problems[0].detail, "Supabase timeout");

  await db.query("update public.discovery_runs set finished_at = now() - interval '2 days', requested_at = now() - interval '2 days'");
  h = (await admin(() => db.query("select public.admin_system_health() as h"))).rows[0].h;
  assert.ok(h.problems.some((p) => p.kind === "schedule_missed"));
});

test("contact details for Help and Privacy: public to read, admins only to set", async () => {
  assert.equal((await anon(() => db.query("select public.get_contact_info() as c"))).rows[0].c, null);
  await rejects(fellow(() => db.query("select public.admin_set_contact_info('a@b.org')")), /Administrator access required/);
  await rejects(anon(() => db.query("select public.admin_set_contact_info('a@b.org')")), /permission denied/);
  await rejects(admin(() => db.query("select public.admin_set_contact_info('not an email')")), /valid email/);
  await admin(() => db.query("select public.admin_set_contact_info(' Team@Example.org ', 'Frontier team')"));
  const c = (await anon(() => db.query("select public.get_contact_info() as c"))).rows[0].c;
  assert.deepEqual(c, { email: "team@example.org", name: "Frontier team" });
  await admin(() => db.query("select public.admin_set_contact_info('')"));
  assert.equal((await fellow(() => db.query("select public.get_contact_info() as c"))).rows[0].c, null);
});
