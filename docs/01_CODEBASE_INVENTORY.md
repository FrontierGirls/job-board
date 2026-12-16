# 01 · Codebase inventory

Audit date: 15 Dec 2026 · Auditor: Claude Code (read-only audit; nothing implemented, refactored or deleted)
Project root: `frontier-job-board/`

## 0. Headline findings about the repository itself

| # | Finding | Why it matters |
|---|---|---|
| R1 | **The Git repository root is the user's home directory (`/Users/admin`), not this project.** `git rev-parse --show-toplevel` → `/Users/admin`. Branch `master`, **no commits**, no remote. | `git add -A` from the wrong folder would stage the whole home directory (`.ssh/`, `.zsh_history`, `.claude.json`, notebooks). The project has never been version-controlled. Create a project-level repository before any further work (see `07_IMPLEMENTATION_PLAN.md`, task P1-01). |
| R2 | **The only matching GitHub repository (`bami25/gt-jobs-agent`) is empty, public and has no Actions secrets.** | The brief says "GitHub has already been configured". Locally there is no evidence of it: no remote, no pushed code, no secrets. The discovery workflow and the `trigger-discovery` Edge Function cannot work until code and secrets are in place. |
| R3 | **No Supabase project is linked.** There is no `supabase/.temp/project-ref`, no `.env`/`.env.local`, and the Supabase CLI is not installed. | The brief says "Supabase has already been configured". Nothing in the repository connects to a live project, so the migrations have **never been applied to a real database** as far as the code shows. |
| R4 | **There are two frontends.** `frontier-opportunity-compass-main/` (Lovable export, TanStack Start) and `web/` (Next.js 16 "fallback frontend" generated on 14 Dec 2026 together with the backend). | The brief asks to integrate the Lovable frontend. The requirements workbook names a Next.js frontend and a replaceable "Ruby's frontend". Which frontend is the production UI is an open decision (see `05_ARCHITECTURE.md` §4). |
| R5 | **The backend, ingestion engine, Edge Functions, workflows and `web/` were all generated in one pass on 14 Dec 2026** (root `CLAUDE.md`: "This codebase was generated in one pass outside the existing repository"). | They are internally consistent and their offline tests pass, but none of it has run against real services. Treat it as "built, offline-tested, never deployed". |
| R6 | The brief names `Frontier_Job_Board_Updated_Requirements.csv`; the actual file is **`docs/requirements/Frontier_Job_Board_Updated_Requirements.xlsx`** (three sheets: Business Details, System Requirement, Scope Decisions). | That workbook was used as the source of truth. |

## 1. Directory tree

Generated dependencies and build output are listed but were not inspected file by file. **Files the audit created** are marked ✱.

```
frontier-job-board/
├── .DS_Store                                  macOS metadata (ignored by .gitignore)
├── .github/workflows/
│   ├── ci.yml                                 CI: Python tests, PGlite DB tests, web lint/typecheck/build
│   └── discovery.yml                          Weekly + manual + admin-triggered discovery run
├── .gitignore
├── .vscode/settings.json                      Editor file-exclusion settings (user-specific)
├── CLAUDE.md                                  Project rules for Claude Code / developers (updated by this audit ✱)
├── IMPLEMENTATION_STATUS.md                   ✱ created by this audit
├── README.md
├── docs/
│   ├── 01_CODEBASE_INVENTORY.md … 09_TEST_REPORT.md   ✱ created by this audit
│   ├── ACCEPTANCE_TESTS.md                    Pre-existing FR/NFR map + manual handover script
│   ├── BACKEND_CONTRACT.md                    Pre-existing shared API contract (Auth, PostgREST, RPC, Edge Functions)
│   ├── OPERATING_GUIDE.md                     Pre-existing one-page admin guide
│   ├── SETUP.md                               Pre-existing setup / deploy / recovery guide
│   └── requirements/Frontier_Job_Board_Updated_Requirements.xlsx   SOURCE OF TRUTH
├── frontier-opportunity-compass-main/         LOVABLE FRONTEND (TanStack Start + Vite + React 19)
│   ├── .lovable/project.json                  Lovable template marker
│   ├── .gitignore .prettierrc .prettierignore
│   ├── AGENTS.md  README.md  roadmap.md
│   ├── bun.lock  bunfig.toml                  Bun lockfile (package manager = Bun)
│   ├── components.json                        shadcn/ui config
│   ├── eslint.config.js  tsconfig.json  vite.config.ts  vitest.config.ts  package.json
│   ├── public/{favicon.png, robots.txt}
│   ├── src/
│   │   ├── assets/frontier_logo.png.asset.json   Pointer to a Lovable-hosted logo (image not in repo)
│   │   ├── components/ui/*.tsx (46 files)        shadcn/ui primitives
│   │   ├── hooks/use-mobile.tsx
│   │   ├── lib/{jobs.ts, utils.ts, error-capture.ts, error-page.ts, lovable-error-reporting.ts}
│   │   ├── routes/{__root.tsx, index.tsx, README.md}
│   │   ├── router.tsx  routeTree.gen.ts  server.ts  start.ts  styles.css
│   │   └── test/{setup.ts, jobs.test.ts, app-routing.test.tsx}
│   ├── node_modules/                          ✱ installed by this audit (npm, --no-package-lock; ignored)
│   ├── .output/  .wrangler/                   ✱ build output from this audit's `vite build` (ignored)
├── ingestion/                                 PYTHON DISCOVERY ENGINE
│   ├── pyproject.toml  requirements.txt  requirements-dev.txt
│   ├── frontier_ingest/
│   │   ├── __init__.py  __main__.py  run.py  db.py  http.py  models.py  offline.py
│   │   ├── classify.py  filters.py  scoring.py  links.py  text.py
│   │   └── connectors/{__init__.py, base.py, ats.py, remote_boards.py, search_apis.py}
│   └── tests/{conftest.py, test_classify.py, test_connectors.py, test_filters.py, test_pipeline.py}
│       └── fixtures/ (12 files: adzuna, arbeitnow, ashby, greenhouse, himalayas, lever, reed,
│                     remoteok, remotive, smartrecruiters(+_detail), weworkremotely.xml)
├── supabase/
│   ├── config.toml                            CLI config (signup off, functions verify_jwt=false)
│   ├── migrations/ 20261214000100_schema.sql … 000500_reference_data.sql
│   ├── functions/{_shared/http.ts, trigger-discovery/index.ts, invite-users/index.ts}
│   └── tests/{harness.mjs, security.test.mjs, package.json, package-lock.json}
│       └── node_modules/                      ✱ installed by this audit (ignored)
└── web/                                       NEXT.JS 16 FALLBACK FRONTEND
    ├── .env.example  .gitignore  AGENTS.md  CLAUDE.md  README.md
    ├── eslint.config.mjs  next.config.ts  package.json  package-lock.json  tsconfig.json
    ├── public/ (empty)
    ├── node_modules/  .next/  next-env.d.ts   ✱ created by this audit's install/build (ignored)
    └── src/
        ├── proxy.ts
        ├── app/  layout.tsx page.tsx not-found.tsx globals.css favicon.ico
        │   ├── (auth)/ actions.ts layout.tsx login/ forgot-password/ set-password/
        │   ├── auth/ callback/ confirm/ signout/
        │   └── (app)/ layout.tsx error.tsx jobs/ jobs/[id]/ admin/{page,layout,loading,actions}
        │        admin/{review,jobs,jobs/[id],jobs/new,runs,sources,users,settings}/page.tsx
        ├── components/ action-form admin-nav auto-refresh brand invite-form job-fields run-discovery-button ui
        └── lib/ action-state auth format supabase/{client,env,proxy,server} backend/{database.types,labels}
```

## 2. File-by-file inventory

Legend. **Layer**: FE = frontend, BE = backend/ingestion, DB = database, AUTH, AUTO = automation, TEST, CFG = configuration, DOC.
**State**: Complete / Incomplete / Redundant / Unused / Mock. **Recommendation**: Retain / Modify / Replace / Remove.

### 2.1 Lovable frontend: `frontier-opportunity-compass-main/`

| File | Purpose and contents | Key exports / dependencies / relationships | Layer | State | Mock? | Recommendation |
|---|---|---|---|---|---|---|
| `package.json` | Name `tanstack_start_ts`. Scripts `dev`, `build`, `test`, `lint`. Deps: TanStack Start 1.168.61, Router 1.170.42, React 19.2, Tailwind 4.3, Radix/shadcn, react-query 5, zod 4, sonner, lucide. Dev: Vite 8.1.7, Vitest 4, `nitro 3.0.260603-beta`, `@lovable.dev/vite-tanstack-config`. | **No `@supabase/supabase-js`.** | CFG | Complete | n/a | Modify (add supabase-js; decide hosting target) |
| `bun.lock`, `bunfig.toml` | Bun lockfile and a 24-hour supply-chain release-age guard. | Bun is the package manager. README says `npm i`. Bun is not installed on this machine. | CFG | Complete | n/a | Retain |
| `.lovable/project.json` | Lovable template id. | Ties the repo to the Lovable editor. | CFG | Complete | n/a | Retain while Lovable sync is wanted |
| `AGENTS.md` | Lovable rules: do not add `supabase/migrations/` here, do not edit generated files, secrets are managed by Lovable. | Conflicts if Lovable Cloud were used for the DB; the project uses its own Supabase. | DOC | Complete | n/a | Retain; note the backend lives in the root `supabase/` |
| `README.md` | The Lovable build prompt: brand colours, KPI cards, **"Pre-populated Mock Data (10 realistic UK … roles)"**, Approve/Reject, weekly drafts. Live URL `frontier-opportunity-compass.lovable.app`. | Documents that the app is a mock-data prototype. | DOC | Complete | Describes mock | Retain |
| `roadmap.md` | Checklist of completed Lovable iterations (Fellow/Admin views, priority partners, expiring-soon). | | DOC | Complete | n/a | Retain |
| `components.json` | shadcn config (new-york style, lucide). | | CFG | Complete | n/a | Retain |
| `eslint.config.js` | typescript-eslint + react-hooks + react-refresh + **prettier as an error rule**. | Causes 182 formatting errors (see `09_TEST_REPORT.md`). | CFG | Complete | n/a | Retain; run `prettier --write` |
| `tsconfig.json` | Strict TS (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`), `@/*` alias. | | CFG | Complete | n/a | Retain |
| `vite.config.ts` | `@lovable.dev/vite-tanstack-config`; server entry `src/server.ts`. The config **defaults Nitro to a Cloudflare Workers target**. | Build output is `.output/` + `wrangler.json`, **not Vercel**. | CFG | Complete | n/a | Modify for Vercel (Nitro `vercel` preset) or host on Cloudflare/Lovable |
| `vitest.config.ts` | jsdom, globals, setup file. | | TEST | Complete | n/a | Retain |
| `public/favicon.png` | 64×64 PNG. | | FE | Complete | n/a | Retain |
| `public/robots.txt` | **Allows all crawlers.** | An authenticated board should be `noindex`. | CFG | Complete | n/a | Modify (disallow) |
| `src/assets/frontier_logo.png.asset.json` | JSON pointer to `/__l5e/assets-v1/…/frontier_logo.png` on Lovable's CDN. **The PNG is not in the repo.** Returns **HTTP 404** when served locally (verified). | Imported by `routes/index.tsx` as the header logo. | FE | Incomplete | n/a | Replace: download the logo into `public/` (or `brand_assets/`) |
| `src/routes/__root.tsx` | HTML shell, head meta, Google Fonts (Space Grotesk, DM Sans), React Query provider, Toaster, 404 page and error boundary. | Uses `reportLovableError`. | FE | Complete | No | Retain |
| `src/routes/index.tsx` (334 lines) | **The entire app.** `Index` component: `useState(SEED_JOBS)`, Fellow/Admin **view toggle** (`useState<View>`), KPI cards, search + 5 filters, "Priority first" sort, job cards with **`{j.fit}% Match`** pill, Approve/Reject buttons (`setStatus`, in memory), detail `Sheet` with verification badges, Apply link, `WeeklyDrafts` (email + WhatsApp text + clipboard copy). | Imports `lib/jobs.ts`, shadcn button/input/select/sheet/tabs/textarea, sonner. | FE | Complete as a prototype | **Yes: all data and actions are mock/in-memory** | Modify (wire to backend; split into routes) |
| `src/lib/jobs.ts` (144 lines) | `Job` type, enums (`Status`, `Location`, `OppType`), `SEED_JOBS` (10 hard-coded jobs), `PRIORITY_EMPLOYERS`, `filterJobs`, `sortJobs`, `isExpiringSoon`, `deadlineStatus`, `dateFromNow`, `emailDraft`, `whatsappDraft`. | Seed data pairs real employer names with **other companies' careers URLs** (e.g. "Siemens" → `kainos.com/careers`, "NatWest" → `careers.ocadogroup.com`, "Deloitte" → `jobs.coop.co.uk`, "Amazon" → `faculty.ai/careers`). Dates are relative to "today". | FE | Complete as a prototype | **Yes (fabricated data)** | Modify: keep the pure helpers (filters, drafts), delete `SEED_JOBS` once data comes from Supabase |
| `src/lib/utils.ts` | `cn()` (clsx + tailwind-merge). | Used everywhere. | FE | Complete | No | Retain |
| `src/lib/error-capture.ts`, `error-page.ts` | SSR error capture and a static 500 page. | `server.ts`, `start.ts`. | FE | Complete | No | Retain |
| `src/lib/lovable-error-reporting.ts` | Forwards boundary errors to Lovable editor hooks (no-op outside the editor). | `__root.tsx`. | FE | Complete | No | Retain |
| `src/router.tsx` | `getRouter()` creating a per-request QueryClient. | | FE | Complete | No | Retain |
| `src/routeTree.gen.ts` | **Generated** route tree (only `/`). | Do not edit by hand. | FE | Generated | No | Retain (regenerates) |
| `src/server.ts`, `src/start.ts` | Worker/SSR entry wrapper; error and CSRF middleware for server functions. | `start.ts` comment explains how to add Supabase auth middleware. | FE | Complete | No | Retain |
| `src/styles.css` | Tailwind 4 theme: **official brand colours** (Aqua `#90EBFE`, Spring Green `#6AFFAD`, Bubblegum `#FF90FE`, Sunshine `#FFEB69`, Near Black `#0C0E0F`) in oklch; fonts; card shadow; brand gradient. | Source of the brand tokens `web/` is missing. | FE | Complete | No | Retain (reuse in `web/` if that becomes primary) |
| `src/hooks/use-mobile.tsx` | Mobile breakpoint hook. | Used only by the unused `ui/sidebar.tsx`. | FE | Complete | No | Unused; retain (scaffold) |
| `src/components/ui/*.tsx` (46 files, 4,362 lines) | shadcn/ui primitives. **Used by the app: `button`, `input`, `select`, `sheet`, `tabs`, `textarea`, `sonner` (7).** Used only by other primitives: `dialog`, `label`, `separator`, `skeleton`, `toggle`, `tooltip`. **Unused (33):** accordion, alert-dialog, alert, aspect-ratio, avatar, badge, breadcrumb, calendar, card, carousel, chart, checkbox, collapsible, command, context-menu, drawer, dropdown-menu, form, hover-card, input-otp, menubar, navigation-menu, pagination, popover, progress, radio-group, resizable, scroll-area, sidebar, slider, switch, table, toggle-group. | `chart.tsx` contains the only `dangerouslySetInnerHTML` (CSS variables, unused). | FE | Complete library | No | Retain (standard scaffold; tree-shaken from builds) |
| `src/test/setup.ts` | jsdom stubs. | | TEST | Complete | n/a | Retain |
| `src/test/jobs.test.ts` | 7 tests asserting **seed-data** shape and filter/sort helpers. | Will break once seed data is removed; rewrite against fixtures. | TEST | Complete | Tests mock data | Modify |
| `src/test/app-routing.test.tsx` | 1 test: `/` resolves to a route. | | TEST | Complete | n/a | Retain/extend |

### 2.2 Database: `supabase/`

| File | Purpose and contents | Key objects | Layer | State | Recommendation |
|---|---|---|---|---|---|
| `config.toml` | CLI config: `enable_signup = false` (invite-only), localhost site URL, both functions `verify_jwt = false`. | | CFG/AUTH | Complete (local only; hosted Auth settings must be set in the dashboard) | Retain |
| `migrations/20261214000100_schema.sql` | Tables `profiles`, `app_settings`, `role_families`, `sources`, `discovery_runs`, `discovery_run_sources`, `jobs` (≈45 columns: public listing fields, moderation fields, lifecycle), `job_events`. Helpers `set_updated_at`, `job_fingerprint` (normalised company + title), trigger `handle_new_user` (every auth user gets a **fellow** profile; role never taken from metadata). | CHECK constraints on every enum; `unique(source_id, source_job_id)`; `apply_url ~* '^https?://'`. | DB | Complete | Retain (append-only) |
| `…000200_security.sql` | `is_admin()`, `is_active_member()`, `require_admin()`; RLS on all 8 tables; **revokes all table privileges from anon/authenticated, then grants SELECT only**; admin-only SELECT policies; own-row profile policy. **`fellow_jobs` view** (security barrier, owner rights, published + unexpired + active member, 18 public columns). `get_job_filter_options()`. | | DB/AUTH | Complete | Retain |
| `…000300_admin_api.sql` | 15 `SECURITY DEFINER` admin RPCs, each starting with `require_admin()`: approve (5-item checklist, notes for "uncertain"), reject, archive, restore, update (allow-list, locks edited fields, clears resolved flags), create (manual, pending), set source enabled (terms confirmation), upsert source, upsert role family, update setting (validated ranges), set user role/status (last-admin protection), request discovery run (one at a time), mark dispatch failed, dashboard summary. Internal: `_log_job_event`, `_find_possible_duplicate`, `_source_config_problem`, `_fail_stale_runs`. | | DB | Complete. **Missing: weekly digest / summary function (FR20)** | Retain; add digest function in a new migration |
| `…000400_ingestion_api.sql` | service_role-only RPCs: `ingest_start_run`, `ingest_record_source_result`, `ingest_finish_run`, `ingest_upsert_jobs` (pending only; respects `locked_fields` and admin decisions; per-row error isolation), `ingest_reconcile_listing` (missing-from-source expiry only for complete listings after N runs), `ingest_expire_past_deadlines`, `ingest_record_link_check` (expire only on 404/410). **Function privileges**: revoke EXECUTE from public/anon/authenticated, explicit grants, default privileges revoked for future functions. | | DB/BE | Complete | Retain |
| `…000500_reference_data.sql` | 6 settings (freshness 18 days, deadline buffer 7 days, etc.), **13 role families** (matching the workbook plus extra match terms), `manual` source, **7 connector sources (all disabled, terms unverified)**, **23 catalogue candidates** (LinkedIn, Indeed, Glassdoor, ATS platforms, 15 employers, 3 boards). | Arbeitnow website `arbeitnow.com` (workbook says `.co.uk`). | DB | Complete | Retain |
| `functions/_shared/http.ts` | CORS (`ALLOWED_ORIGINS`, **default `*`**), JSON helper, env helpers. | | BE | Complete | Modify (set `ALLOWED_ORIGINS`) |
| `functions/trigger-discovery/index.ts` | Admin calls → `admin_request_discovery_run()` with the caller's JWT → GitHub `workflow_dispatch` (`GITHUB_TOKEN`, `GITHUB_REPO`, `GITHUB_REF` default `main`) → on failure `admin_mark_run_dispatch_failed`. | Deno, `npm:@supabase/supabase-js@2`. | BE/AUTO | Complete, **never executed** | Retain; deploy and test |
| `functions/invite-users/index.ts` | Admin check via `rpc('is_admin')` with caller JWT → service-role `inviteUserByEmail` (≤100/call) → optional promotion to admin. | Needs `SITE_URL` secret and custom SMTP. | BE/AUTH | Complete, **never executed** | Retain; deploy and test |
| `tests/harness.mjs` | Boots PGlite, stubs Supabase roles/auth schema/default privileges, applies all migrations, helpers to act as anon/fellow/admin/service. | | TEST | Complete | Retain |
| `tests/security.test.mjs` | **21 tests**: RLS denial, fellow column restrictions, checklist rules, rediscovery preserves decisions/edits, expiry rules, runs, sources, users, settings. | | TEST | Complete; **21/21 pass** | Retain; add digest tests later |
| `tests/package.json`, `package-lock.json` | `@electric-sql/pglite`. | | TEST | Complete | Retain |

### 2.3 Ingestion engine: `ingestion/`

| File | Purpose and contents | Key functions/classes | State | Recommendation |
|---|---|---|---|---|
| `pyproject.toml`, `requirements*.txt` | Python ≥3.11; only runtime dependency `httpx`; dev `pytest`. | | Complete | Retain |
| `frontier_ingest/run.py` | CLI and orchestrator. Loads settings, role families and enabled sources from Supabase (or the migration file offline); per-source `process_source` (fetch → evaluate → enrich → re-evaluate → link check → upsert in chunks of 100 → reconcile); deadline expiry; re-check of stale links (≤200); run status completed/partial/failed; GitHub step summary; `--offline --dry-run`. | `run_discovery`, `process_source`, `recheck_live_links`, `main` | Complete. **Gap: only `connector.fetch()` is wrapped; a DB error during upsert/reconcile aborts the whole run** (it is recorded as failed, so nothing is lost). | Modify (isolate per-source DB errors) |
| `db.py` | Minimal PostgREST client (`rpc`, `select`); supports legacy JWT and `sb_secret_` keys. | `Supabase`, `DbError` | Complete | Retain |
| `http.py` | httpx client with UA, retries on 429/5xx, `Retry-After`, per-source pacing; **never logs query strings** (API keys). | `Http`, `HttpError` | Complete | Retain |
| `models.py` | `RawJob`, `FetchResult(complete)`, `NormalisedJob.to_payload`, `RoleFamily`, `Source`. | | Complete | Retain |
| `offline.py` | Parses role families out of the reference-data migration (single source of truth for offline mode). | `load_role_families` | Complete | Retain |
| `classify.py` | Rule-based geography (London / North West / UK other / outside UK, ~250 place names, US/AU overrides), remote UK-eligibility verdict, workplace type, role-family match (longest phrase), seniority (title words + years of experience), opportunity type, employer-stated eligibility sentences, sponsorship detection. | `classify_geography`, `match_role_family`, `classify_seniority`, `classify_opportunity_type`, `extract_eligibility` | Complete. English-only rules (a Dutch "Junior Consultant" listing matched in the live dry run). | Retain; tune |
| `filters.py` | Keep/drop decision + review flags: role family, too senior, outside UK / other UK region, unknown location/eligibility (flag), freshness (18 d), deadline buffer (7 d), unknown dates (flag). | `Settings`, `evaluate`, `Decision` | Complete | Retain |
| `scoring.py` | Internal fit score 0–100 (title match, core family, seniority, region, recency, deadline, training keywords, employer ATS, flags). Never published. | `fit_score` | Complete | Retain |
| `links.py` | Concurrent HEAD/GET link checks; 404/410 = broken; anything else non-2xx/3xx = error (unverified). | `check_links` | Complete | Retain |
| `text.py` | HTML→text (strips script/style, 8,000-char cap), date parsers (ISO, unix, UK dd/mm/yyyy, RFC 822), salary formatter. | | Complete | Retain |
| `connectors/base.py` | `Connector` interface, `Context` (http, settings, families, env), `ConnectorConfigError`, `dedupe`. | | Complete | Retain |
| `connectors/ats.py` | Greenhouse, Lever (US/EU), Ashby, SmartRecruiters (paged, detail enrichment ≤60). `complete_listing = True`. Never uses Greenhouse `updated_at` as posting date. | `parse_greenhouse/lever/ashby/smartrecruiters(_detail)` | Complete; **not live-tested** (no employer boards configured) | Retain; live-test with real boards |
| `connectors/remote_boards.py` | Arbeitnow, Himalayas (`expiryDate` deliberately not a deadline), Remotive, Remote OK (skips legal notice), We Work Remotely RSS. | | Complete; **live-tested in this audit (all 5 fetched)** | Retain |
| `connectors/search_apis.py` | Adzuna (discards predicted salaries, 2.5 s pacing) and Reed (Basic auth, **`expirationDate` stored as deadline**). | | Complete; **not live-tested (no keys)** | Retain; validate Reed deadline semantics |
| `connectors/__init__.py` | Registry of 11 connectors. | `REGISTRY` | Complete | Retain |
| `tests/test_*.py`, `conftest.py`, `fixtures/*` | 34 test functions → **95 test cases** (parametrised). Fixtures were **written from documentation, not captured responses** (root `CLAUDE.md`). | | Complete; **95/95 pass** | Replace fixtures with trimmed real responses |

### 2.4 Next.js fallback frontend: `web/`

All pages are server-rendered per request. Data comes **only** from Supabase (anon key + user session). Admin changes go through `actions.ts` → admin RPCs. No mock data.

| File(s) | Purpose | State | Recommendation |
|---|---|---|---|
| `package.json`, `package-lock.json` | Next 16.5.1, React 19.3.1, `@supabase/ssr`, `@supabase/supabase-js`, Tailwind 4.3.3, ESLint 10. | Complete | Retain |
| `.env.example` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (warns never to add service key). | Complete | Retain |
| `next.config.ts` | Security headers (X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy). No CSP. | Complete | Modify later (add CSP) |
| `AGENTS.md`, `CLAUDE.md`, `README.md` | Next.js 16 agent notes. | Complete | Retain |
| `src/proxy.ts`, `lib/supabase/proxy.ts` | Session refresh + redirect signed-out users to `/login` (convenience only). | Complete | Retain |
| `lib/supabase/{client,server,env}.ts` | Browser/server Supabase clients. | Complete | Retain |
| `lib/auth.ts` | `getCurrentUser` (verified claims + profile), `requireUser`, `requireAdmin`. | Complete | Retain |
| `lib/backend/database.types.ts` | **Hand-written** DB types matching the migrations. | Complete; not regenerated from a live project | Regenerate after `db push` |
| `lib/backend/labels.ts` | Display labels; `CHECKLIST` (5 items); `EMPLOYER_CONNECTORS`. | Complete | Retain (reusable by Lovable) |
| `lib/format.ts`, `lib/action-state.ts` | Date helpers, PostgREST-safe search term, error messages. | Complete | Retain |
| `app/(auth)/*`, `app/auth/*` | Login, forgotten password, set password, invite/recovery callbacks (`token_hash`, PKCE `code`, hash-token), sign-out. | Complete; untested E2E. Minor open-redirect gap in `safeNext` (backslash). | Retain; harden |
| `app/(app)/jobs/page.tsx`, `jobs/[id]/page.tsx` | Fellow board (search, 4 filters, sort, pagination, empty/error states) and detail page (apply link `rel="noopener noreferrer nofollow"`, eligibility, attribution). Reads only `fellow_jobs`. | Complete; untested E2E | Retain |
| `app/(app)/admin/*` | Overview (dashboard RPC, run status, auto-refresh), review queue, all jobs, job detail (checklist approve, reject, archive, restore, edit, history, duplicate link), new job, runs, sources (enable/disable, add employer board, settings), users (invite, role, access), settings (rules, role families). | Complete; untested E2E. **No weekly summary page.** | Retain |
| `components/*` | `ActionForm` (aria-live messages, optional confirm), admin nav, auto-refresh, temporary `Brand` wordmark, invite form (Edge Function), job fields, run-discovery button (Edge Function), UI primitives. | Complete; **temporary branding** | Modify branding |
| `app/globals.css` | **Temporary design tokens** (purple `#4c2fd8`), not the Frontier palette. | Incomplete (branding) | Replace tokens with Lovable's palette |

### 2.5 Automation, configuration and docs

| File | Purpose | State | Recommendation |
|---|---|---|---|
| `.github/workflows/discovery.yml` | Cron `17 6 * * 1` (Mon 06:17 UTC), `workflow_dispatch` with `run_id`/`sources`; secrets via env (no shell injection); 30-min timeout; concurrency group. | Complete; **never run** (repo empty, no secrets) | Retain |
| `.github/workflows/ci.yml` | Three jobs: pytest, PGlite DB tests, web lint/typecheck/build. **Does not test the Lovable frontend.** | Complete; never run | Modify (add Lovable job if adopted) |
| `.gitignore` | Ignores env files, node_modules, build output, Python caches, `.vscode/*`. | Complete | Retain |
| `.vscode/settings.json` | User editor preferences (hides `tsconfig.json` files, Retool entries). Ignored by `.gitignore`. | User-specific | Retain locally |
| `README.md`, `CLAUDE.md`, `docs/*.md` | Overview, engineering rules, setup, operations, contract, acceptance tests. Pre-existing docs describe `web/` as the UI and do not mention the Lovable frontend. They mark FR07/FR20 "out of scope", which contradicts the workbook ("Should have (proposed)", client confirmation pending). | Complete for `web/`; **out of date for the Lovable decision** | Modify |

## 3. Redundancy and overlap

- **Two complete UIs for the same purpose.** `web/` is functional against the backend; Lovable is visual only. Keeping both long-term doubles maintenance. The requirements allow a fallback frontend, so `web/` can stay as the fallback and admin tool while Lovable becomes the Fellow-facing UI (see `05_ARCHITECTURE.md`).
- **Duplicated domain models.** Lovable's `Job` type (`lib/jobs.ts`) and enum values differ from the database: statuses `"Pending Review"/"Approved"/"Rejected"` vs `pending/published/rejected/archived/expired`; locations `"UK Remote"` vs `uk_remote`; type `"Full-time"` vs `job`; families like `"AI & Automation"` vs the 13 agreed families. See `08_INTEGRATION_CONTRACT.md` for the mapping.
- **Unused scaffolding**: 33 unused shadcn components and `use-mobile.tsx`. Harmless; no action needed.
