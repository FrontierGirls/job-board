// Deleting closed roles from the admin portal (20261216000700): the row stays in the database.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createDb, createUser, as, rejects, job } from "./harness.mjs";

let db, adminId, fellowId, srcId, runId;
const svc = (fn) => as(db, "service_role", null, fn);
const admin = (fn) => as(db, "authenticated", adminId, fn);
const fellow = (fn) => as(db, "authenticated", fellowId, fn);
const anon = (fn) => as(db, "anon", null, fn);
const byExt = async (ext) => (await db.query("select * from public.jobs where source_job_id = $1", [ext])).rows[0];
const upsert = (rows) => svc(() => db.query("select public.ingest_upsert_jobs($1, $2, $3)", [runId, srcId, JSON.stringify(rows)]));
const del = (who, ids) => who(() => db.query("select public.admin_delete_jobs($1::uuid[]) as r", [ids]));

before(async () => {
  db = await createDb();
  adminId = await createUser(db, "admin@example.org", { role: "admin" });
  fellowId = await createUser(db, "fellow@example.org");
  srcId = (await db.query("select id from public.sources where key = 'adzuna'")).rows[0].id;
  runId = (await svc(() => db.query("select (public.ingest_start_run(null, 'manual', null)).id"))).rows[0].id;
  await upsert(["d-rej", "d-arch", "d-exp", "d-pend", "d-pub"].map((id) => job({ source_job_id: id, title: `Business Analyst ${id}` })));
  const id = async (ext) => (await byExt(ext)).id;
  await admin(async () => {
    await db.query("select public.admin_reject_job($1, 'Not relevant')", [await id("d-rej")]);
    await db.query("select public.admin_approve_job($1, '{}'::jsonb, null)", [await id("d-arch")]);
    await db.query("select public.admin_archive_job($1, 'Filled')", [await id("d-arch")]);
    await db.query("select public.admin_approve_job($1, '{}'::jsonb, null)", [await id("d-pub")]);
  });
  await db.query("update public.jobs set deadline = current_date - 1 where source_job_id = 'd-exp'");
  await svc(() => db.query("select public.ingest_expire_past_deadlines()"));
});

test("admins delete rejected, removed and expired roles; live roles are never deleted", async () => {
  const ids = await Promise.all(["d-rej", "d-arch", "d-exp", "d-pend", "d-pub"].map(async (e) => (await byExt(e)).id));
  assert.deepEqual((await byExt("d-exp")).status, "expired");
  const r = (await del(admin, ids)).rows[0].r;
  assert.deepEqual(r, { deleted: 3, skipped: 2 });
  for (const e of ["d-rej", "d-arch", "d-exp"]) {
    const j = await byExt(e);
    assert.ok(j, `${e} is kept in the database`);
    assert.ok(j.hidden_at, `${e} is deleted from the portal`);
    assert.equal(j.hidden_by, adminId);
  }
  for (const e of ["d-pend", "d-pub"]) assert.equal((await byExt(e)).hidden_at, null, `${e} is live and stays`);
  const ev = (await db.query("select count(*)::int n from public.job_events where action = 'deleted'")).rows[0].n;
  assert.equal(ev, 3, "each deletion is in the review history");
  // Deleting again changes nothing.
  assert.deepEqual((await del(admin, ids)).rows[0].r, { deleted: 0, skipped: 5 });
  await rejects(del(admin, []), /at least one/);
});

test("only admins can delete roles", async () => {
  const id = (await byExt("d-rej")).id;
  await rejects(del(fellow, [id]), /Administrator access required/);
  await rejects(del(anon, [id]), /permission denied/);
});

test("rediscovery does not re-add a deleted role; a deleted role re-listed as live returns to Review", async () => {
  const before = (await db.query("select count(*)::int n from public.jobs")).rows[0].n;
  await upsert([job({ source_job_id: "d-rej", title: "Business Analyst d-rej" })]);
  assert.equal((await db.query("select count(*)::int n from public.jobs")).rows[0].n, before, "no duplicate row");
  const rej = await byExt("d-rej");
  assert.equal(rej.status, "rejected");
  assert.ok(rej.hidden_at, "a rejected role stays deleted");

  const archId = (await byExt("d-arch")).id;
  await admin(() => db.query("select public.admin_restore_job($1, 'Back after all')", [archId]));
  const back = await byExt("d-arch");
  assert.equal(back.status, "pending");
  assert.equal(back.hidden_at, null, "a role that is live again is visible again");
});
