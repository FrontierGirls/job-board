// Saved roles and the Account page (20261216000800).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createDb, createUser, as, rejects, job } from "./harness.mjs";

let db, adminId, fellowId, otherId, disabledId, live, pending;
const svc = (fn) => as(db, "service_role", null, fn);
const admin = (fn) => as(db, "authenticated", adminId, fn);
const fellow = (fn) => as(db, "authenticated", fellowId, fn);
const other = (fn) => as(db, "authenticated", otherId, fn);
const disabled = (fn) => as(db, "authenticated", disabledId, fn);
const anon = (fn) => as(db, "anon", null, fn);

before(async () => {
  db = await createDb();
  adminId = await createUser(db, "admin@example.org", { role: "admin" });
  fellowId = await createUser(db, "fellow@example.org", { fullName: "Ada Fellow" });
  otherId = await createUser(db, "other@example.org");
  disabledId = await createUser(db, "off@example.org", { status: "disabled" });
  const src = (await db.query("select id from public.sources where key = 'adzuna'")).rows[0].id;
  const run = (await svc(() => db.query("select (public.ingest_start_run(null, 'manual', null)).id"))).rows[0].id;
  await svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3)", [run, src, JSON.stringify([
    job({ source_job_id: "s-live", title: "Business Analyst" }),
    job({ source_job_id: "s-pend", title: "Automation Specialist", company: "Other Co" }),
  ])]));
  const id = async (e) => (await db.query("select id from public.jobs where source_job_id = $1", [e])).rows[0].id;
  live = await id("s-live");
  pending = await id("s-pend");
  await admin(() => db.query("select public.admin_approve_job($1, '{}'::jsonb, null)", [live]));
});

test("Fellows save and unsave live roles and see only their own saves", async () => {
  await rejects(anon(() => db.query("select public.fellow_save_job($1)", [live])), /permission denied/);
  await rejects(disabled(() => db.query("select public.fellow_save_job($1)", [live])), /Sign in to save/);
  await rejects(fellow(() => db.query("select public.fellow_save_job($1)", [pending])), /no longer on the board/);
  await rejects(fellow(() => db.query("insert into public.job_saves (user_id, job_id) values ($1, $2)", [fellowId, live])),
    /permission denied/);

  await fellow(() => db.query("select public.fellow_save_job($1)", [live]));
  await fellow(() => db.query("select public.fellow_save_job($1)", [live])); // idempotent
  const mine = (await fellow(() => db.query("select * from public.fellow_my_saved_jobs()"))).rows;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].job_id, live);
  assert.equal(mine[0].is_open, true);
  for (const col of ["fit_score", "status", "review_flags", "internal_notes"]) assert.ok(!(col in mine[0]));

  assert.equal((await other(() => db.query("select * from public.fellow_my_saved_jobs()"))).rows.length, 0);
  assert.equal((await other(() => db.query("select * from public.job_saves"))).rows.length, 0);
  assert.equal((await admin(() => db.query("select * from public.job_saves"))).rows.length, 0, "admins do not see saves");

  // A closed role stays saved, marked not open.
  await db.query("update public.jobs set deadline = current_date - 1 where id = $1", [live]);
  assert.equal((await fellow(() => db.query("select is_open from public.fellow_my_saved_jobs()"))).rows[0].is_open, false);
  await db.query("update public.jobs set deadline = null where id = $1", [live]);

  await fellow(() => db.query("select public.fellow_unsave_job($1)", [live]));
  assert.equal((await fellow(() => db.query("select * from public.fellow_my_saved_jobs()"))).rows.length, 0);
});

test("members change only their own display name", async () => {
  const r = (await fellow(() => db.query("select * from public.update_my_profile($1)", ["  Ada   Lovelace "]))).rows[0];
  assert.equal(r.full_name, "Ada Lovelace");
  assert.equal(r.role, "fellow");
  assert.equal(r.email, "fellow@example.org");
  await fellow(() => db.query("select public.update_my_profile('')"));
  assert.equal((await db.query("select full_name from public.profiles where id = $1", [fellowId])).rows[0].full_name, null);
  await rejects(fellow(() => db.query("select public.update_my_profile($1)", ["x".repeat(101)])), /up to 100/);
  await rejects(disabled(() => db.query("select public.update_my_profile('X')")), /Sign in/);
  await rejects(anon(() => db.query("select public.update_my_profile('X')")), /permission denied/);
  // The other Fellow's name is untouched; nobody can change role or status this way.
  assert.equal((await db.query("select role, status from public.profiles where id = $1", [fellowId])).rows[0].role, "fellow");
  await rejects(fellow(() => db.query("update public.profiles set full_name = 'X' where id = $1", [fellowId])), /permission denied/);
});
