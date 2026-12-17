// Test harness: boots PGlite, stubs the parts of Supabase the migrations rely on
// (auth schema, auth.uid(), anon/authenticated/service_role roles, default
// privileges), then applies every migration in supabase/migrations in order.
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, "..", "migrations");

const SUPABASE_STUBS = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant anon, authenticated, service_role to postgres;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb,
  raw_app_meta_data jsonb default '{}'::jsonb,
  invited_at timestamptz,
  last_sign_in_at timestamptz,
  created_at timestamptz default now()
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(coalesce(
    current_setting('request.jwt.claim.sub', true),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  ), '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

-- Supabase's defaults: client roles get everything on new objects in public.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

export async function createDb() {
  const db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    try {
      await db.exec(readFileSync(join(migrationsDir, file), "utf8"));
    } catch (err) {
      throw new Error(`Migration ${file} failed: ${err.message}`);
    }
  }
  return db;
}

/** Create an auth user (the trigger creates the profile). Returns the id. */
export async function createUser(db, email, { role = "fellow", status = "active", fullName = null } = {}) {
  const { rows } = await db.query(
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [email, JSON.stringify(fullName ? { full_name: fullName } : {})],
  );
  const id = rows[0].id;
  await db.query("update public.profiles set role = $2, status = $3 where id = $1", [id, role, status]);
  return id;
}

/**
 * Run `fn` as a Supabase client role. `userId` sets auth.uid().
 * Always resets back to the superuser afterwards.
 */
export async function as(db, role, userId, fn) {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId ?? ""]);
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
  }
}

/** Expect a promise to reject; returns the error message. */
export async function rejects(promise, pattern) {
  try {
    await promise;
  } catch (err) {
    if (pattern && !pattern.test(err.message)) {
      throw new Error(`Rejected with "${err.message}", expected ${pattern}`);
    }
    return err.message;
  }
  throw new Error(`Expected rejection${pattern ? ` matching ${pattern}` : ""}, but it succeeded`);
}

export function job(overrides = {}) {
  return {
    source_job_id: "job-1",
    title: "Business Analyst",
    company: "Acme Ltd",
    location: "London",
    region: "london",
    workplace_type: "hybrid",
    opportunity_type: "job",
    seniority: "entry",
    role_family: "Business Analysis",
    description: "Help teams adopt AI tools.",
    // One link per advert: identical links mean the same advert (certain duplicate, 20261217000100).
    apply_url: `https://acme.example/jobs/${overrides.source_job_id ?? "job-1"}`,
    posted_at: new Date().toISOString(),
    deadline: null,
    uk_eligibility: "yes",
    review_flags: ["unknown_deadline"],
    fit_score: 72,
    raw: { id: 1 },
    ...overrides,
  };
}

export const FULL_CHECKLIST = {
  employer_legitimate: "yes",
  application_link_works: "yes",
  role_is_live: "yes",
  deadline_valid: "yes",
  uk_eligible: "yes",
};
