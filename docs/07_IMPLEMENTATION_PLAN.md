# 07 · Backend and integration implementation plan

**Goal:** a working end-to-end MVP: real discovery → pending queue → human approval → Fellows see published roles in the (Lovable) frontend → weekly summary text for manual sending.

**Starting point:** backend code is largely complete and offline-tested. Most remaining work is **deployment, configuration, three backend fixes, and Lovable integration**. See `05_ARCHITECTURE.md` §5 for frontend options A/B/C. This plan assumes **Option B** (Lovable for Fellows + core review, `web/` as admin console). Tasks that change under A or C are marked.

Complexity: S (< 2 h), M (½–1 day), L (1–3 days). Priority: **MVP** = mandatory for handover; **Enh** = can be deferred.
**∥** = can run in parallel with other tasks in the same phase.

## Critical path (shortest route to a demo)

```
P1-01 repo ─► P1-02 push ─► P2-01 db push ─► P3-01 auth config ─► P3-03 first admin
                                   │                                   │
                                   ├─► P10-01 secrets ─► P10-03 first discovery run ─► P8 review real jobs
                                   └─► P7-01 Lovable supabase client ─► P7-02 auth ─► P9-01 board ─► P12 deploy
```

If 16 Dec is firm, deploy `web/` (re-skinned, Option C, P12-03) for the demo once P3-03 and P10-03 are done. Continue the Lovable integration afterwards.

---

## Phase 1: Repository foundation

| ID | Description | Req IDs | Files | Depends on | Deliverable | Acceptance test | Pri | Cx | Blockers |
|---|---|---|---|---|---|---|---|---|---|
| P1-01 | Create a **project-level Git repo** in `frontier-job-board/` (not the home directory). Initial commit of existing code (no `node_modules`, `.output`, `.wrangler`, `.next`, `.env*`). | NFR03, AC17 | `.gitignore` (add `.output/`, `.wrangler/`, `.tanstack/`) | — | Clean repo with history | `git rev-parse --show-toplevel` = project folder; `git ls-files` contains no secrets | MVP | S | User decision on home-dir `.git` |
| P1-02 | Push to a **client-controlled** GitHub repo (private recommended) on `main`. Decide between the existing empty `bami25/gt-jobs-agent` and a Girls Talk org repo. | BR Ownership, FR18 | — | P1-01 | Code on default branch | CI workflow runs on push | MVP | S | Stakeholder: repo owner/visibility |
| P1-03 ∥ | Decide how the Lovable code lives with the backend: **monorepo folder** (`frontier-opportunity-compass-main/` → `frontend/`) vs separate Lovable-synced repo. Lovable sync expects its own repo root. | FR21 | — | — | Written decision | — | MVP | S | Frontend contributor |
| P1-04 ∥ | Add the Lovable app to CI (bun install, vitest, tsc, build); run `prettier --write` once to clear 182 lint errors (formatting only, no logic change; agree with contributor). | NFR05 | `.github/workflows/ci.yml` | P1-03 | Green CI for both frontends | CI passes | Enh | S | Contributor agreement |

## Phase 2: Database schema and migrations

| ID | Description | Req IDs | Files | Depends on | Deliverable | Acceptance test | Pri | Cx | Blockers |
|---|---|---|---|---|---|---|---|---|---|
| P2-01 | `supabase link` + `supabase db push` to the client project (dev project first if available). | FR05 | `supabase/migrations/*` | P1-02 | Schema live | Table Editor shows 8 tables, 31 sources, 13 role families | MVP | S | Supabase project access |
| P2-02 | Regenerate `database.types.ts` from the live project; diff against the hand-written file. | FR21 | `web/src/lib/backend/database.types.ts` | P2-01 | Generated types | `npm run typecheck` passes | MVP | S | — |
| P2-03 ∥ | New migration: **revoke default table privileges** for anon/authenticated (security M1) + PGlite test. | NFR03 | `supabase/migrations/2026121X_default_privileges.sql`, `supabase/tests/security.test.mjs` | — | Migration + test | New test passes | MVP | S | — |
| P2-04 | Run Supabase **Security Advisor / Performance Advisor**; record results. | NFR03 | — | P2-01 | Advisor report | No errors (the `fellow_jobs` owner-rights view warning is expected and documented) | MVP | S | — |

## Phase 3: Authentication and authorisation

| ID | Description | Req IDs | Files | Depends on | Deliverable | Acceptance test | Pri | Cx | Blockers |
|---|---|---|---|---|---|---|---|---|---|
| P3-01 | Hosted Auth: disable sign-ups; Site URL + redirect URLs for each frontend (`/auth/callback`, `/auth/confirm`); email templates using `token_hash`. | FR12, FR19 | `docs/SETUP.md` §2 | P2-01 | Auth configured | Invite email link lands on set-password | MVP | S | Frontend URLs known |
| P3-02 | Custom SMTP provider (built-in sender is limited to a few emails/hour). | FR19, NFR06 | — | P3-01 | SMTP live | 5 test invites delivered | MVP | S | **Client: SMTP provider/cost** |
| P3-03 | Create the first admin (invite + SQL `update profiles set role='admin'`). | FR06 | — | P3-01 | Admin account | Admin sees `/admin` | MVP | S | Demola's email |
| P3-04 ∥ | Harden redirect checks (security L1) and use `SITE_URL` for reset links (L2). | NFR03 | `web/src/app/(auth)/actions.ts`, `auth/confirm/route.ts`, `callback-handler.tsx` | — | Patch | Unit check: `/\evil.com` → `/` | Enh | S | — |

## Phase 4: Job discovery and ingestion

| ID | Description | Req IDs | Files | Depends on | Deliverable | Acceptance test | Pri | Cx | Blockers |
|---|---|---|---|---|---|---|---|---|---|
| P4-01 | **Isolate per-source DB errors** in `process_source` (gap G1). | FR02, NFR01, NFR08, AC02 | `ingestion/frontier_ingest/run.py`; `tests/test_pipeline.py` | — | Fix + test | New test: upsert raising for source A still runs source B; run = partial_failure | MVP | S | — |
| P4-02 ∥ | Obtain **Adzuna** and **Reed** developer keys (free); dry-run offline with keys. | FR01, AC04 | — | — | Keys in a local `.env` (never committed) | `--offline --dry-run --sources adzuna,reed` returns London/NW matches | MVP | S | Account creation by the team |
| P4-03 ∥ | Identify which priority employers (Siemens, NatWest, Deloitte, Amazon, PwC, SAP, Visa…) and other UK employers use **Greenhouse / Lever / Ashby / SmartRecruiters**; add as employer sources. | FR01, FR16, REF-SRC | via admin UI (`admin_upsert_source`) | P2-01 | ≥5 employer boards configured | Each live dry run fetches > 0 jobs | MVP | M | Research |
| P4-04 | Validate **Reed `expirationDate`** semantics (G2); change the mapping if it is not an application deadline. | FR04, NFR04 | `connectors/search_apis.py`; `tests/test_connectors.py` | P4-02 | Decision + code/test | Test reflects the decision | MVP | S | — |
| P4-05 ∥ | Replace documentation-based fixtures with trimmed **real responses** (5 public boards already parse live data). | FR01 | `ingestion/tests/fixtures/*` | P4-02/03 | Real fixtures | pytest green | Enh | M | — |
| P4-06 | Raise when **all** Adzuna/Reed calls fail regardless of count (G4). | NFR01 | `search_apis.py` | — | Patch + test | Test: 2/2 failures → source failed | Enh | S | — |

## Phase 5: Filtering, deduplication and verification

| ID | Description | Req IDs | Files | Depends on | Deliverable | Acceptance test | Pri | Cx | Blockers |
|---|---|---|---|---|---|---|---|---|---|
| P5-01 | Tune role-family match terms and add a non-English/non-UK guard using real data (live dry run matched 4 of 909, one in Dutch). | FR02, AC08 | `classify.py`, role families via admin settings | P4-02/03 | Tuned rules | Relevance sample ≥ 80% (AC08) | MVP | M | Reviewer time |
| P5-02 | Relevance sampling procedure: rate first 20–30 pending roles; record method and result. | AC08, ST02 | `docs/ACCEPTANCE_TESTS.md` (results table) | P10-03 | Recorded result | Documented % | MVP | S | Demola |
| P5-03 ∥ | (Optional) public `is_verified` boolean in `fellow_jobs` if Lovable's verification badges are kept. **Security change → migration + test.** | FR22 | new migration; `security.test.mjs` | Stakeholder | View column | Test: Fellow sees boolean only, never checklist/notes | Enh | S | Decision |

## Phase 6: Backend services and API contracts

| ID | Description | Req IDs | Files | Depends on | Deliverable | Acceptance test | Pri | Cx | Blockers |
|---|---|---|---|---|---|---|---|---|---|
| P6-01 | **`admin_weekly_digest(p_since timestamptz default now()-interval '7 days', p_limit int default 10)`**: admin-only; returns newly published, still-live jobs (public columns + `published_at`), ordered by `fit_score desc, published_at desc`, capped at `p_limit` (8–10). Revoke/grant per invariant 5; PGlite tests. | FR20, FR07, AC05, AC06 | new migration; `security.test.mjs`; `database.types.ts`; `BACKEND_CONTRACT.md` | P2-01 (for deploy) | RPC + tests | Fellow call → 42501; admin gets ≤ limit newly published rows; expired excluded | MVP* | S | *Stakeholder confirms FR07/FR20 scope |
| P6-02 ∥ | (Only if priority partners are confirmed) `employers` table or `sources.is_priority` + exposure in `fellow_jobs` as `is_priority_employer`. Migration + tests. | (not in reqs) | new migration | Stakeholder | — | — | Enh | M | **Stakeholder** |
| P6-03 | Update `BACKEND_CONTRACT.md` with new RPCs and the Lovable mapping (see `08_INTEGRATION_CONTRACT.md`). | FR21, AC09 | `docs/BACKEND_CONTRACT.md` | P6-01 | Updated contract | Review | MVP | S | — |

## Phase 7: Frontend integration (Lovable foundation)

| ID | Description | Req IDs | Files | Depends on | Deliverable | Acceptance test | Pri | Cx | Blockers |
|---|---|---|---|---|---|---|---|---|---|
| P7-01 | Add `@supabase/supabase-js` (+ `@supabase/ssr` for cookie sessions in TanStack Start SSR); `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`; browser and server client helpers. Copy `database.types.ts`. | FR21, FR12 | `frontier-opportunity-compass-main/package.json`, `src/lib/supabase/*.ts`, `.env.example` | P2-02 | Client wired | `tsc` passes; a test query returns `[]` when signed out | MVP | M | P1-03 |
| P7-02 | Auth routes: `/login`, `/forgot-password`, `/set-password`, `/auth/callback`, `/auth/confirm`; sign-out; `beforeLoad` guards (signed-in for `/jobs*`, admin for `/admin*`); replace the view toggle with role-based nav. Reuse `web/` flows as reference. | FR12, AC12 | `src/routes/{login,forgot-password,set-password}.tsx`, `src/routes/auth/*.tsx`, `src/routes/_authed.tsx`, `src/routes/_authed/admin.tsx` | P7-01, P3-01 | Real login | M1, M2 pass on Lovable | MVP | L | — |
| P7-03 | Split the single page into routes: `/jobs`, `/jobs/$id`, `/admin`, `/admin/review`, `/admin/jobs/$id`, `/admin/weekly`. Keep existing components and styling. | FR13, FR14 | `src/routes/**` | P7-02 | Routed app | Routing test updated | MVP | M | — |
| P7-04 | Data mapping layer: DB row ↔ UI `Job` (see `08_INTEGRATION_CONTRACT.md` §3); delete `SEED_JOBS` from runtime code (keep as a test fixture). | FR13, NFR04 | `src/lib/jobs.ts`, `src/lib/mappers.ts`, `src/test/*` | P7-01 | Mapper + tests | Vitest on mapper | MVP | M | — |
| P7-05 | Logo: download from Lovable into `public/frontier-logo.png` (or `brand_assets/`) and reference it locally. | Branding | `src/assets/*`, `public/` | — | Local logo | Logo renders off-Lovable | MVP | S | Asset access |

## Phase 8: Administrator operations (Lovable)

| ID | Description | Req IDs | Files | Depends on | Deliverable | Acceptance test | Pri | Cx | Blockers |
|---|---|---|---|---|---|---|---|---|---|
| P8-01 | Admin dashboard KPIs from `admin_dashboard_summary` (map: Total discovered = sum of statuses; Pending; Published 7 d; Expiring soon = computed from live jobs). | FR06 | `src/routes/_authed/admin/index.tsx` | P7-03 | Live KPIs | Values match DB | MVP | S | — |
| P8-02 | Review queue from `jobs` (status pending, ordered by fit_score), showing review flags and fit score (admin only). | FR06 | `admin/review.tsx` | P7-03 | Queue | Matches `web/` queue | MVP | M | — |
| P8-03 | **Approve with checklist** (5 items yes/uncertain + note) → `admin_approve_job`; **Reject** → `admin_reject_job`; toasts from RPC errors. | FR06, FR22, AC03, AC13 | `admin/jobs.$id.tsx`, reuse `CHECKLIST` from `labels.ts` | P8-02 | Persisted moderation | M4: approve → Fellow sees it after refresh | MVP | M | — |
| P8-04 | Archive / restore / edit / manual add in Lovable **(Option A only)**. Under Option B, link to `web/` ("Open in admin console"). | FR15 | — | — | — | M5 | MVP (A) / Enh (B) | L | — |
| P8-05 | Sources, runs, discovery trigger, users/invites, settings in Lovable **(Option A only)**. Under Option B, use `web/`. | FR16, FR17, FR19 | — | — | — | M3, M7, M9 | MVP (A) / Enh (B) | L | — |
| P8-06 | Weekly drafts tab: call `admin_weekly_digest`, reuse `emailDraft` / `whatsappDraft`; cap at 8–10; "Nothing is sent automatically" note stays. | FR20, FR07, AC05, AC06 | `admin/weekly.tsx`, `lib/jobs.ts` | P6-01 | Real drafts | Draft lists ≤ 10 roles published in last 7 days | MVP* | S | Stakeholder (FR07/20) |

## Phase 9: Fellows portal (Lovable)

| ID | Description | Req IDs | Files | Depends on | Deliverable | Acceptance test | Pri | Cx | Blockers |
|---|---|---|---|---|---|---|---|---|---|
| P9-01 | Board from `fellow_jobs` with server-side search (`ilike` on title/company/description/location), filters from `get_job_filter_options` (region, role family, opportunity type, **workplace type**), pagination, loading/error states. | FR13, AC14 | `src/routes/_authed/jobs/index.tsx` | P7-04 | Live board | M6 | MVP | M | — |
| P9-02 | Detail view (`/jobs/$id` or the existing Sheet) from `fellow_jobs` by id; Apply opens `apply_url` with `noopener noreferrer`; show `source_attribution`. | FR14 | `jobs/$id.tsx` | P9-01 | Detail | M6 | MVP | S | — |
| P9-03 | **Remove fit score, status pills and verification badges from Fellow views** (or use P5-03's boolean). Replace "AI summary" with a description excerpt. | FR10, NFR03, FR09 | `routes/index.tsx` pieces | P9-01 | Compliant UI | No score in DOM for a Fellow | MVP | S | — |
| P9-04 | Deadline filter (Expiring soon / 7+ days / Not stated) computed client-side from `deadline` (expired never reaches Fellows). | FR13 | — | P9-01 | Filter | Unit test | Enh | S | — |
| P9-05 | Account menu: email, sign out, change password link. | FR12 | header component | P7-02 | Account UI | M1 | MVP | S | — |
| P9-06 | Keyboard access for job cards (button/link semantics). | NFR07 | job card | P9-01 | A11y fix | Tab + Enter opens details | Enh | S | — |

## Phase 10: Automation

| ID | Description | Req IDs | Files | Depends on | Deliverable | Acceptance test | Pri | Cx | Blockers |
|---|---|---|---|---|---|---|---|---|---|
| P10-01 | GitHub Actions secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `REED_API_KEY`. | FR18, FR17 | — | P1-02, P2-01 | Secrets set | Manual workflow run succeeds | MVP | S | Key owner |
| P10-02 | Deploy Edge Functions; set `GITHUB_TOKEN` (fine-grained, Actions R/W, this repo only), `GITHUB_REPO`, `GITHUB_REF`, `SITE_URL`, `ALLOWED_ORIGINS`. | FR17, FR19 | `supabase/functions/*` | P1-02, P2-01 | Functions live | "Run discovery now" → run row Queued → Running → Completed | MVP | S | Supabase CLI install |
| P10-03 | Enable sources after **terms review**; run discovery manually; then rerun (safe-rerun check). | FR01, FR03, NFR12, AC16 | — | P10-01, P4-02/03 | First real data | M3, M8 | MVP | M | Terms review by admin |
| P10-04 | Confirm the weekly cron fires on Monday (or trigger `schedule` path manually). | FR18, NFR01 | — | P10-01 | Scheduled run | Run with trigger=schedule | MVP | S | Calendar |

## Phase 11: Security and testing

| ID | Description | Req IDs | Files | Depends on | Deliverable | Acceptance test | Pri | Cx | Blockers |
|---|---|---|---|---|---|---|---|---|---|
| P11-01 | M10 direct-request tests against the live project using a Fellow token (`jobs` → `[]`, `admin_approve_job` → denied, `fellow_jobs?select=fit_score` → error). | AC15, NFR03 | `docs/ACCEPTANCE_TESTS.md` results | P2-01, P3-03 | Recorded results | All three denied | MVP | S | — |
| P11-02 | Lovable integration tests (Vitest): mapper, guards, no-score rendering for Fellows. | NFR03, FR10 | `src/test/*` | P7-04, P9-03 | Tests | Pass in CI | MVP | M | — |
| P11-03 ∥ | Set `ALLOWED_ORIGINS`; add CSP; `robots` noindex in Lovable; self-host fonts. | NFR03, NFR09 | various | — | Hardening | Headers present | Enh | S | — |
| P11-04 | Full manual handover script M1–M10 on deployed site(s); record actuals. | All ACs | `docs/ACCEPTANCE_TESTS.md` | P12 | Signed results | — | MVP | M | — |

## Phase 12: Vercel deployment

| ID | Description | Req IDs | Files | Depends on | Deliverable | Acceptance test | Pri | Cx | Blockers |
|---|---|---|---|---|---|---|---|---|---|
| P12-01 | Lovable on Vercel: switch the Nitro preset to `vercel` (via `defineConfig({ vite: … })`/Nitro config) or host on Cloudflare/Lovable instead; set `VITE_SUPABASE_*`. | AC17 | `vite.config.ts` | P7-01 | Deployed Lovable | Production URL serves `/login` | MVP | M | **Client: hosting choice/plan** |
| P12-02 | `web/` on Vercel, root directory `web`, env vars; separate URL (e.g. `admin.` subdomain). | AC17, FR21 | — | P2-01 | Deployed admin console | `/admin` works for admin | MVP | S | Vercel plan eligibility |
| P12-03 | *(Option C fallback for the 16 Dec demo)* Copy Lovable palette, fonts and logo into `web/src/app/globals.css` and `components/brand.tsx`; deploy `web/`. | Branding, AC11 | `web/src/app/globals.css`, `web/src/components/brand.tsx` | P2-01 | Branded working MVP | Demo script | MVP (if C) | S | Decision |
| P12-04 | Add production URLs to Supabase Auth redirect list and `SITE_URL`. | FR12 | — | P12-01/02 | Config | Invite + reset links work | MVP | S | — |

## Phase 13: Documentation and handover

| ID | Description | Req IDs | Files | Depends on | Deliverable | Acceptance test | Pri | Cx | Blockers |
|---|---|---|---|---|---|---|---|---|---|
| P13-01 | Update `OPERATING_GUIDE.md`, `SETUP.md`, `BACKEND_CONTRACT.md`, `ACCEPTANCE_TESTS.md` for the chosen frontend(s), digest, and hosting. | AC09 | `docs/*` | P12 | Updated docs | Review by Demola | MVP | M | — |
| P13-02 | 30-minute handover session; Demola runs discovery, review, publish/remove, sources and invites unaided. | AC10 | — | P11-04 | Sign-off | AC10 checklist | MVP | S | Scheduling |
| P13-03 | Record pilot targets (30+ roles, 80% relevance, times, 2 pilot updates) with genuine numbers and agreed shortfalls. | ST01–ST06, AC04, AC07 | `docs/ACCEPTANCE_TESTS.md` | P10-03 | Results table | — | MVP | S | Pilot volunteers |

## Parallel work streams

- **Stream 1 (backend/devops):** P1-01 → P1-02 → P2 → P3 → P10 → P11-01.
- **Stream 2 (ingestion quality):** P4-01, P4-02, P4-03, P4-04, then P5-01 (starts immediately; offline dry runs need no database).
- **Stream 3 (Lovable):** P7-01 against a dev Supabase project as soon as P2-01 exists, then P7 → P9 → P8. Can start P7-04/P7-05 immediately.
- **Stream 4 (decisions):** stakeholder items below. These block P6-01 scope, P6-02, P5-03, P12-01 hosting.

## MVP vs deferred

**MVP (mandatory):** P1-01/02, P2-01/02/03/04, P3-01/02/03, P4-01/02/03/04, P5-01/02, P6-01* /03, P7-01…05, P8-01/02/03/06*, P9-01/02/03/05, P10-01…04, P11-01/02/04, P12-01 or P12-03, P12-02/04, P13-01/02/03. (*subject to the FR07/FR20 confirmation)

**Deferred / enhancements:** P1-04, P3-04, P4-05, P4-06, P5-03, P6-02, P8-04/05 (Option B), P9-04, P9-06, P11-03; FR09 AI summaries, FR11 source discovery, FR23 saved jobs/tracking, automated Gmail drafts.

## Decisions needed from stakeholders

1. **Frontend strategy** A / B / C, and what is demonstrated on 16 Dec.
2. **FR07/FR20**: human-reviewable summaries in MVP (proposed) vs automated Gmail drafts (original Must have).
3. **Priority partners**: a Lovable feature that is not in the requirements. Keep it (needs data model) or drop it?
4. **Show verification badges to Fellows?** (needs a public boolean; security change).
5. **Hosting**: Vercel plan eligibility for an organisation; Lovable on Vercel vs Cloudflare.
6. **Repo ownership/visibility**, Supabase project ownership, SMTP provider.
7. **Onboarding** (invite-only), privacy notice and retention.
8. **Revised handover/pilot dates** given that nothing is deployed on 15 Dec.
