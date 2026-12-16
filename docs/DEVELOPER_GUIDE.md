# Developer guide: Frontier Job Board

Guidance for developers working in this repository. Read this first.

## What this is

A standalone, authenticated job board for ~200 **Women into Frontier Tech** Fellows, run by **Demola and the Girls Talk team**.
Weekly discovery finds entry-to-mid-level roles in AI adoption, implementation, automation and digital transformation
(London, North West England, or remote with UK eligibility). Every role is **reviewed by a human** before Fellows see it.
Notion is no longer in scope. Email/WhatsApp drafting is **out of scope** (the client drafts those themselves).

Source of truth for requirements: `docs/requirements/Frontier_Job_Board_Updated_Requirements.xlsx` (sheets: Business
Details, System Requirement, Scope Decisions). `docs/ACCEPTANCE_TESTS.md` maps each FR/NFR to code and tests.

## Architecture

```
GitHub Actions (daily cron / manual / admin-triggered)
  └─ ingestion/ (Python 3.12, httpx only) ── service_role key ──▶ Supabase Postgres
                                                                   ├─ tables + RLS
                                                                   ├─ ingest_* functions (service_role only)
                                                                   ├─ admin_* functions (SECURITY DEFINER, require_admin())
                                                                   └─ fellow_jobs view (published, unexpired, public columns)
web/ (Next.js 16 + Tailwind 4, Vercel) ── anon key + user session ──▶ same Supabase (Auth + PostgREST)
supabase/functions/ (Deno Edge Functions)
  ├─ trigger-discovery: admin_request_discovery_run() then GitHub workflow_dispatch
  ├─ invite-users: Supabase Auth invites by email (invite-only onboarding; needs SMTP for a cohort)
  └─ create-access-link: one-time invitation / password reset links an admin copies and shares (no email)
```

The **shared backend contract** (`docs/BACKEND_CONTRACT.md`) is the database API + Edge Functions. `web/` is a
replaceable fallback frontend: another frontend (e.g. Ruby's) must work without touching the database, ingestion
or business rules. Do not put business rules in `web/`.

## Repository map

| Path | What |
|---|---|
| `supabase/migrations/` | Schema, security, admin API, ingestion API, reference data (role families, source catalogue, settings). Append-only. |
| `supabase/tests/` | Database tests in PGlite (in-process Postgres, no Docker): RLS, permissions, moderation, expiry. `npm test`. |
| `supabase/functions/` | Edge Functions `trigger-discovery`, `invite-users`, `create-access-link`, `delete-user`. |
| `ingestion/frontier_ingest/` | Discovery engine. `run.py` orchestrates; `connectors/` per source; `classify.py` + `filters.py` apply the rules; `scoring.py` internal fit score; `links.py` link checks; `db.py` PostgREST client. |
| `ingestion/tests/` | pytest with saved fixtures (no network). |
| `web/src/app/` | `(auth)` sign-in pages, `(app)/jobs` Fellow board, `(app)/admin` admin portal, `auth/*` email-link handlers. |
| `web/src/lib/backend/` | `database.types.ts` (DB types), `labels.ts` (display labels, approval checklist). |
| `.github/workflows/` | `discovery.yml` (weekly + manual + admin), `ci.yml` (all three test suites + web build). |
| `docs/` | Setup, operating guide, backend contract, acceptance tests. |

## Commands

```bash
# Database tests (PGlite, ~15s)
cd supabase/tests && npm install && npm test

# Ingestion tests
cd ingestion && pip install -r requirements-dev.txt && python -m pytest -q

# Try connectors against the LIVE public APIs with no database (prints what would be queued)
cd ingestion && python -m frontier_ingest --offline --dry-run --sources remotive,remoteok,himalayas,weworkremotely,arbeitnow
ADZUNA_APP_ID=... ADZUNA_APP_KEY=... python -m frontier_ingest --offline --dry-run --sources adzuna

# Full run against Supabase (needs SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in the environment)
cd ingestion && python -m frontier_ingest --dry-run      # reads config, writes nothing
cd ingestion && python -m frontier_ingest                # real run

# Web app
cd web && cp .env.example .env.local   # fill in URL + anon/publishable key
npm install && npm run dev             # http://localhost:3000
npm run lint && npm run typecheck && npm run build

# Supabase
npx supabase link --project-ref <ref>
npx supabase db push                                   # apply migrations
npx supabase functions deploy trigger-discovery invite-users delete-user create-access-link
npx supabase gen types typescript --project-id <ref> --schema public > web/src/lib/backend/database.types.ts
```

## Invariants: do not break these

1. **Nothing publishes or sends automatically.** Ingestion only inserts `pending` jobs. Only `admin_approve_job()`
   (an administrator's explicit Approve on one role) sets `published`. Since migration 0600 an empty checklist
   means one-click approval (client decision 16 Dec 2026); a supplied checklist is still validated. No score can publish anything.
2. **Browser clients never write tables.** All writes go through `SECURITY DEFINER` functions that start with
   `perform public.require_admin();`. Never add INSERT/UPDATE/DELETE RLS policies for `anon`/`authenticated`.
3. **The service_role / secret key never reaches the browser or Git.** It lives only in GitHub Actions secrets
   (ingestion) and Supabase's own Edge Function env. `web/` uses only the anon/publishable key.
4. **Fellows read jobs only through `public.fellow_jobs`.** Never expose `fit_score`, `review_flags`, `verification`,
   `internal_notes`, `raw`, `status` or unpublished rows. Adding a column to the view is a security change: add a test.
5. **New SQL functions:** Supabase grants EXECUTE to `anon`/`authenticated` by default. Every migration that adds a
   function must `revoke execute ... from public, anon, authenticated` and grant explicitly. Add a test in
   `supabase/tests/security.test.mjs`. In tests, call composite-returning functions as `select * from f(...)`,
   never `select (f(...)).*` (Postgres evaluates the function once per column).
6. **No fabricated data.** Unknown posting date / deadline / eligibility stay NULL and become review flags.
   Never use an "updated" date as a posting date (Greenhouse `updated_at`). Never store predicted salaries
   (Adzuna `salary_is_predicted=1`). Himalayas `expiryDate` is not a deadline.
7. **Expiry must be provable.** A failed or empty fetch never expires anything. Only connectors whose
   `complete_listing = True` (full employer boards) feed "missing from source" expiry, and only after
   `missing_runs_before_expiry` consecutive successful runs. Link checks expire only on HTTP 404/410.
8. **Rediscovery preserves human decisions.** `ingest_upsert_jobs` never changes rejected/archived/published
   status and never overwrites fields in `locked_fields` (anything an admin edited).
9. **Sources start disabled** with `terms_status = 'unverified'`; enabling requires an admin to confirm terms.
   Catalogue entries (`connector = 'catalogue'`) cannot be enabled.
10. **Migrations are append-only.** Never edit an applied migration; add a new timestamped file, then regenerate
    `database.types.ts` and update `docs/BACKEND_CONTRACT.md`.

## Next.js 16 notes (web/)

This is Next.js 16.5 and differs from older versions: see `web/AGENTS.md` and read
`web/node_modules/next/dist/docs/` before changing framework-level code.
- `src/proxy.ts` (not `middleware.ts`) refreshes the Supabase session and redirects signed-out users.
- `cacheComponents` is deliberately **off** (every page is per-user and dynamic).
- `params` / `searchParams` / `cookies()` are async. `PageProps<"/route">` and `LayoutProps` are global type helpers.
- Server Actions live in `src/app/(app)/admin/actions.ts`; each calls `requireAdmin()` and then a DB function.
- Forms use `ActionForm` (`src/components/action-form.tsx`), which returns `ActionState` messages in an aria-live region.
- Fonts: system stack only (no `next/font/google`), so builds work offline. Brand tokens are in `src/app/globals.css`.

## How to…

**Add a connector**: add a `Connector` subclass with a pure `parse_*` function in `ingestion/frontier_ingest/connectors/`,
register it in `connectors/__init__.py`, save a real response under `ingestion/tests/fixtures/`, add parser tests, then a
migration that extends the `sources.connector` CHECK constraint and inserts a disabled catalogue row (and update
`_source_config_problem` if it needs config). Set `complete_listing = True` only if the API returns the whole board.

**Add a role family or change filters**: admins can edit role families in Admin → Settings. Code rules live in
`classify.py` (geography, seniority, opportunity type, eligibility) and `filters.py` (keep/drop + flags).

**Add an admin feature**: write the SQL function first (with `require_admin()`, grants and a PGlite test), add it to
`database.types.ts` and `BACKEND_CONTRACT.md`, then call it from a Server Action.

## If this repo already had code

This codebase was built outside the existing repository. If the repository already contains
an earlier Python ingestion engine or connectors: compare them with `ingestion/frontier_ingest/connectors/`,
keep whichever matches the live API responses better, and port it to the `Connector` interface (pure `parse_*`
function + fixture test). Keep the database invariants above either way.

## Status and next steps (as of 14 Dec 2026)

Done and tested offline: schema/RLS/API (21 DB tests), ingestion engine with 11 connectors (95 tests on fixtures),
Edge Functions (Deno typecheck clean), GitHub workflows, web app (lint/typecheck/build clean; every page was
rendered against a mock Supabase API and checked on desktop and mobile).

Not yet verified (no network or Supabase project in the build environment):
1. **Connectors against live APIs.** Fixtures were written from the providers' documented formats, not captured
   responses. Run the offline dry run above for each source, fix any field-name drift, and replace fixtures with
   real (trimmed) responses.
2. **End-to-end against the real Supabase project.** Follow `docs/SETUP.md`, then run the manual script in
   `docs/ACCEPTANCE_TESTS.md` (admin + Fellow journeys, security checks).
3. **Edge Functions** have not been executed; deploy and test both from the admin portal.
4. **Auth emails:** configure custom SMTP and the email templates in `docs/SETUP.md` before inviting a cohort.
5. **Brand:** swap the temporary tokens in `web/src/app/globals.css` and `web/src/components/brand.tsx`.

Deferred by the requirements (post-MVP): AI summaries (FR09), automatic new-source discovery (FR11), saved/applied
tracking (FR23), automated email/WhatsApp drafts (FR07, FR20: client drafting manually).

---

## Audit findings (15 Dec 2026): read before building

A full codebase and requirements audit was done on 15 Dec 2026. Outputs: `docs/01_CODEBASE_INVENTORY.md` …
`docs/09_TEST_REPORT.md`, `docs/04_REQUIREMENTS_TRACEABILITY.csv`, and `IMPLEMENTATION_STATUS.md` (progress tracker).

### Product context (from the requirements workbook)
- Delivery target: **16 Dec 2026** MVP demo and handover. Budget < £10/month. ~200 Fellows; invite-only (proposed).
- Original success targets: 30+ verified live roles, 80%+ relevance, weekly operating time < 45 min,
  verification < 15 min, 2 pilot updates, 8–10 roles per weekly update. Record genuine actuals; never fabricate.
- Requirement priorities live in the workbook (`System Requirement` sheet). "Proposed" rows and every row in
  `Scope Decisions` still need client confirmation.

### Two frontends: decision pending
- `frontier-opportunity-compass-main/` is the **Lovable export** (TanStack Start + React 19 + Vite + Tailwind 4 +
  shadcn, Bun). It is a **mock-data prototype**: one route, `SEED_JOBS` in React state, a Fellow/Admin view toggle
  with **no auth**, nothing persists, and it **shows the internal fit score to Fellows** (non-compliant). It has the
  official brand palette and fonts; the logo lives only on Lovable's CDN. It builds for Cloudflare Workers, not Vercel.
- `web/` (Next.js) is complete against the backend but uses temporary branding.
- Options A/B/C are in `docs/05_ARCHITECTURE.md` §5. Integration mapping is in `docs/08_INTEGRATION_CONTRACT.md`.
  Preserve the Lovable design and components; do not migrate it to another framework.

### Status conflict to resolve
`docs/ACCEPTANCE_TESTS.md` and the paragraph above call FR07/FR20 "out of scope". The workbook lists them as
**Should have (proposed)**: human-reviewable weekly email/WhatsApp summaries (no automatic sending). The Lovable
prototype already has a draft generator. Treat this as **requires stakeholder confirmation**. If confirmed, add an
admin-only `admin_weekly_digest` RPC (plan task P6-01) rather than building selection logic in a frontend.

### Additional engineering rules (from the audit)
11. **Never commit from the home directory.** The enclosing git repo is rooted at `/Users/admin` (it would pick
    up `.ssh/` etc.). Create a project-level repository first (plan P1-01).
12. **No seed or fabricated jobs in any deployed build.** Lovable's `SEED_JOBS` may only be used as a test fixture.
13. **Fellow views never render** `fit_score`, `status`, `review_flags`, `verification`, or `internal_notes`,
    whatever frontend is used.
14. Lovable integration uses only `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` (or publishable key).
15. Every new table must `enable row level security`; until default table privileges are revoked (plan P2-03),
    new tables inherit Supabase's default grants.
16. Known backend gaps: per-source DB errors abort a run (`run.py`, G1); Reed `expirationDate` used as deadline
    needs validation (G2). See `docs/03_BACKEND_AUDIT.md`.

### Verified in the audit (offline)
pytest 95 passed · PGlite 21/21 · web lint/typecheck/build clean · Lovable vitest 8/8, tsc clean, build OK,
eslint 182 Prettier errors · live dry run of 5 public boards: 909 fetched → 4 matched. Nothing is deployed:
no Supabase project linked, the GitHub repo `bami25/gt-jobs-agent` is empty with no secrets.
