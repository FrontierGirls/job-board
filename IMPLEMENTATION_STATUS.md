# Implementation status: Frontier Job Board

**Last updated:** 15 Dec 2026 (audit baseline) · **Delivery target:** 16 Dec 2026
Detail: `docs/01`–`09`. Row-level status: `docs/04_REQUIREMENTS_TRACEABILITY.csv`. Plan: `docs/07_IMPLEMENTATION_PLAN.md`.

## 1. One-paragraph status

The backend (Supabase schema, RLS, admin and ingestion APIs, Python discovery engine with 11 connectors, Edge Functions, GitHub workflows) and a Next.js fallback frontend are **written and pass all offline tests**. **Nothing is deployed:** there is no linked Supabase project, the GitHub repo is empty with no secrets, and no frontend is hosted. The Lovable frontend that stakeholders have seen is an **on-brand mock**: no auth, no backend, no persistence, and it shows internal scores to Fellows. The MVP is therefore **not demonstrable end to end today**. The fastest route is in `docs/07_IMPLEMENTATION_PLAN.md` (critical path).

## 2. Coverage

### Method
- Each requirement row in the matrix has exactly one status, chosen from the brief's list. Status reflects the **best implementation anywhere in the repo** (backend + `web/`). Gaps in Lovable are noted in the row and pull FR10/NFR03/NFR04 down to "Partially implemented".
- **"Fully implemented and verified"** = code exists **and** automated tests covering it were executed in this audit. All such verification is **offline** (pytest fixtures, PGlite, builds); none is against deployed services.
- **"Implemented"** below = Fully implemented and verified + Implemented but untested.
- Percentages are simple counts of matrix rows, with no weighting by priority or effort. Deferred rows are shown both inside and outside the denominator.

### Functional requirements (23)

| Status | Count |
|---|---|
| Fully implemented and verified | 7 (FR01, FR02, FR03, FR04, FR05, FR08, FR22) |
| Implemented but untested | 8 (FR06, FR12, FR13, FR14, FR15, FR16, FR19, FR21) |
| Partially implemented | 1 (FR10: Lovable exposes score) |
| Frontend only | 1 (FR20: Lovable mock) |
| Requires stakeholder confirmation | 1 (FR07) |
| Blocked | 2 (FR17, FR18: no repo/secrets/deploy) |
| Not implemented | 1 (FR11, Could) |
| Deferred | 2 (FR09, FR23) |

**Implemented: 15/23 (65%); 15/21 (71%) excluding deferred. Verified offline: 7/23 (30%). Verified end to end: 0/23.**

### Non-functional requirements (12)
Fully verified 2 (NFR05, NFR08) · Implemented but untested 3 (NFR02, NFR07, NFR10) · Partially 3 (NFR03, NFR04, NFR12) · Blocked 2 (NFR01, NFR11) · Stakeholder confirmation 2 (NFR06, NFR09).
**Implemented: 5/12 (42%); a further 3 partial.**

### Acceptance criteria (18)
Fully verified 4 (AC01, AC03, AC13, AC15) · Implemented but untested 2 (AC12, AC14) · Partially 2 (AC02, AC09) · Frontend only 2 (AC05, AC06) · Blocked 7 (AC04, AC07, AC08, AC10, AC11, AC16, AC17) · Stakeholder confirmation 1 (AC18).
**Met with evidence: 4/18 (22%), all at database/engine level. Success targets ST01–ST06: 0/6 measured (blocked).**

### By layer (capability counts; capabilities listed so the counts can be checked)

| Layer | Capabilities counted | Implemented | Tested offline | Running live |
|---|---|---|---|---|
| **Frontend: `web/`** | 25 = login, logout, reset, set-password, invite callback, route guards, board list, search, filters incl. workplace, job detail, apply link, hide internal data, admin dashboard, review queue, approve with checklist, reject, edit, manual add, archive/restore, sources, runs, trigger discovery, users/invites, settings, weekly summary | 24 (missing weekly summary) | build/lint/types only | 0 |
| **Frontend: Lovable** | same 25 | **0 wired to backend**; 10 present as mock UI (board list, search, filters w/o workplace, detail, apply link, dashboard, review queue, approve w/o checklist, reject, weekly summary); "hide internal data" **fails** | 8 unit tests on seed data | 0 (local mock only) |
| **Backend (engine + API)** | 10 = connectors, normalise, filter/flags, dedupe, link verification, expiry, scoring, decision-preserving upsert, admin RPCs, weekly digest RPC | 9 (digest missing) | 9 | 5 of 11 connectors parsed live data (dry run, no DB) |
| **Database** | 6 = schema, RLS, Fellow view, admin functions, ingestion functions, applied to hosted project | 5 | 5 (PGlite) | 0 (not applied) |
| **Auth & security** | 8 = login/logout, reset, invite-only onboarding, role checks, RLS, secrets kept server-side, hosted Auth config + SMTP, Lovable auth | 6 (`web/` + DB); hosted config and Lovable auth missing | RLS/role checks (PGlite) | 0 |
| **Automation** | 4 = weekly cron, manual Actions run, admin-triggered run, run history | 4 | run history (PGlite) | 0 (never executed) |
| **Deployment** | 4 = code on GitHub, Supabase project, Edge Functions deployed, frontend on Vercel | 0 | — | 0 |

## 3. Completed work (to date)
- Backend schema, security, admin + ingestion APIs, reference data (5 migrations), 21 DB tests.
- Ingestion engine, 11 connectors, 95 tests; live parsing confirmed for 5 public boards.
- Edge Functions `trigger-discovery`, `invite-users` (written; not executed).
- `web/` Fellow board + full admin portal (builds clean).
- Lovable branded prototype (mock).
- Audit documentation `docs/01`–`09`; developer guide updated.

## 4. Outstanding requirements (MVP)
1. Deploy: project-level git repo → GitHub → Supabase `db push` → Auth/SMTP → first admin → secrets → Edge Functions → frontend on Vercel.
2. Real data: Adzuna/Reed keys, UK employer ATS boards, source terms review, first discovery run, relevance sample.
3. Backend fixes: per-source DB error isolation (G1), Reed deadline validation (G2), default table privileges (M1), weekly digest RPC (G3, if FR20 confirmed).
4. Frontend: decide A/B/C; if Lovable: Supabase client, auth, routes, data mapping, remove scores/seed data, checklist approval, digest drafts, local logo, Vercel preset.
5. Handover: update docs for the chosen frontend, run M1–M10, 30-minute session, record success-target actuals.

## 5. Known defects

| ID | Defect | Severity | Owner/plan |
|---|---|---|---|
| H1 | Git repo rooted at home directory | High | P1-01 |
| H2 | Lovable: no auth, public admin view | High | P7-02 |
| H3 | Lovable: fit score shown to Fellows | High | P9-03 |
| H4 | No test against hosted Supabase | High | P11-01 |
| T3 | Lovable: decisions not persisted | High | P8-03 |
| M1 | Default table privileges not revoked | Medium | P2-03 |
| M3 | Fabricated listings in a possibly public Lovable app | Medium | P7-04 / unpublish |
| G1/M5 | Per-source DB error aborts run | Medium | P4-01 |
| G2/M6 | Reed deadline semantics | Medium | P4-04 |
| T2 | Lovable logo 404 off-platform | Medium | P7-05 |
| T4 | Low live yield from keyless sources | Medium | P4-02/03, P5-01 |
| T5 | Lovable builds for Cloudflare | Medium | P12-01 |
| L1–L8 | See `docs/06_SECURITY_AUDIT.md` | Low | P3-04, P11-03 |
| T1 | Lovable Prettier lint errors | Low | P1-04 |

## 6. Blockers
- **Stakeholder decisions:** frontend strategy (A/B/C); FR07/FR20 scope; priority partners; showing verification to Fellows; hosting plan; repo ownership/visibility; SMTP provider; onboarding/privacy; **revised demo/handover date**.
- **Access:** Supabase project credentials; GitHub repo admin (secrets); Adzuna/Reed developer accounts; Lovable logo file; Supabase CLI install.

## 7. Progress log

| Date | Change |
|---|---|
| 14 Dec 2026 | Backend, ingestion, Edge Functions, workflows and `web/` generated; offline tests pass. |
| 15 Dec 2026 | Full audit. Lovable export assessed (mock). Live dry run of 5 public sources. Docs 01–09, this file, and developer-guide audit section added. No code changed, nothing deployed. |
| 15 Dec 2026 (evening) | **Lovable integrated with the backend (local only).** supabase-js, real auth (login, reset, invite callback, set password), route guards, `/jobs` Fellow board on `fellow_jobs`, `/admin` review with 5-item approval checklist, reject/unpublish/restore, weekly drafts from new `admin_weekly_digest` RPC (migration + PGlite test; 22/22 DB tests). Seed data removed from runtime; fit score/status/verification hidden from Fellows; workplace filter added. Fixed `supabase/config.toml` (`[auth.email] enable_signup=false` disabled all email logins). Verified in headless Chrome against a local Supabase stack with real discovered jobs: both journeys, persistence after reload, Fellow blocked from `/admin`. Lovable: tsc clean, 19/19 tests, eslint 0 errors. Not deployed. |
| 15 Dec 2026 (late) | Product-owner changes: header shows "Frontier Jobs" only (logo removed). Fellow page: count cards removed, "Welcome back, <first name>" from `profiles.full_name`, "Family" filter renamed "Category", workplace filter removed (FR13 lists workplace type: confirm with client). **Application tracking (FR23) brought forward from post-MVP:** `job_applications` table + `fellow_mark_applied` / `fellow_unmark_applied` / `fellow_my_applications` (own rows only, no admin access; 23/23 DB tests). After Apply, Fellows are asked "Did you apply?" and can see/undo a My Applications list. CV generation was considered and **dropped** (no paid API; requirements exclude CV collection). Browser-tested locally. Privacy scope now includes "which roles a Fellow applied to": needs client sign-off (NFR09). |
| 15 Dec 2026 (late) | Fellow board: **Sort by Most relevant / Date added.** `fellow_jobs` gains `relevance_rank` (order of the hidden fit score, never the score; migration `20261215000300` + security test, 24/24 DB tests). Subtitle under the welcome removed. Lovable 23/23 tests. Browser-tested locally. |
| 16 Dec 2026 (V1 live) | **Production deployed.** Supabase project `frontier-job-board` (ref `xqubuardmfghpjyfnkqd`, GirlsTalk org, eu-west-1): 13 migrations applied; baseline verified (171 sources all off, only `manual` permitted, 0 jobs, RLS on every table, no anon grants on admin functions). Auth: invite-only, Site URL + redirects set via `[remotes.production]` in `supabase/config.toml`. Edge Functions deployed (unauthenticated calls → 401), settings SITE_URL, ALLOWED_ORIGINS, GITHUB_REPO/WORKFLOW/REF. Vercel project `frontier-job-board` (team Frontier Fellow Job Board), root `frontier-opportunity-compass-main`, linked to FrontierGirls/job-board (auto-deploy from `main`): https://frontier-job-board.vercel.app (security headers and noindex verified; bundle uses the publishable key only). First admin invited. **Still needed:** `GITHUB_TOKEN` function secret (admin "Run discovery" button), Actions secrets for discovery, custom SMTP before inviting Fellows. |
| 16 Dec 2026 (V1 release prep) | **Search as you type** (Fellow and admin): each typed word must start a word of the title, company, location or category; titles starting with the text come first; every extra letter only narrows the list (descriptions are no longer searched). **Production prep:** V1 frontend = Lovable app on Vercel (Nitro `vercel` preset verified locally), `vercel.json`, `package-lock.json` (npm ci), `.env.example`, security headers on every page (no framing, nosniff, referrer policy, HSTS, noindex), `robots.txt` disallows all, CI job for the Lovable app, SETUP.md §6 rewritten. Tests: Lovable 43/43. |
| 16 Dec 2026 (evening) | **Greenhouse expansion** (no connector rebuild): 691 employer names tested on the official Job Board API → 150 boards (21 EU-hosted; EU boards are served by the standard API, `boards-api.eu` does not exist) → 111 with London/NW/remote-UK roles. 98 new boards added **off + unverified** (migration `20261216000200`, skips existing keys/tokens and cross-platform duplicates, re-runnable; PGlite test), measurements refreshed on 16 existing boards. Terms: Greenhouse grants no reuse licence; per-employer confirmation required. **Fix:** Greenhouse `offices` no longer override a job's stated location (Copenhagen/Remote-France roles were classed as London); more non-UK cities. Yield: 4 qualifying roles in 15,746 listings. None of the client's 13 named employers is on Greenhouse. Controlled local run on permitted sources: 11 sources, 0 failures, 24 matched, 0 duplicates, nothing auto-published. Tests: DB 31/31, pytest 130/130, Lovable 42/42. Nothing committed, pushed or deployed. |
| 16 Dec 2026 (later) | **North West by place:** roles show their city/town; Location filter (Fellow + admin) offers North West England (all) + the 7 NW cities, large towns when present; ingestion knows ~40 more NW towns. **Combined access:** wording in People (Give/Remove Admin Access, 'Admin + Fellow', invite as 'Fellow + Administrator'); admins already had full Fellow access. **Dates:** manual roles dated by when added (migration `20261216000100`, trigger + backfill, PGlite test); external roles keep the source date. **Match %** explained in OPERATING_GUIDE (rules, no AI). Tests: DB 30/30, pytest 129/129, Lovable vitest 41/41 + tsc/prettier/build, web tsc/eslint; browser checks pass. Nothing committed, pushed or deployed. |
| 16 Dec 2026 | **EU roles filtered out:** three Arbeitnow roles (Utrecht, Noordwijk, a remote role titled '(France)') had reached review as 'location unclear'. Added local-language country names and ~100 European cities, accent folding in text matching, country-in-title check for unclear locations, and a source-level rule for Arbeitnow (European board). 18 new pytest cases (121 total); live dry run: 11 EU roles dropped, UK roles kept, Adzuna unchanged. **Location filter** in Fellow and admin views: London, North West England, Remote (UK) always in that order; others only when present. Existing local pending role 'Customs AI … (France)' remains in the queue (discovery does not revisit already-queued roles) — reject it. |
| 15 Dec 2026 (23:30) | **Admin page decluttered (client request):** KPI cards and the duplicate Weekly button removed; header is "Admin" with last-run status inline and two actions (Add Opportunity, Run Discovery Now); single-row tabs with a pending count on Review; Review opens on "To review" with status chips + counts, one search box and a collapsible Filters panel (active-filter count); role cards replaced by a compact list (title, match %, employer · location · category, posted date, deadline, flags, actions; details open in the side panel); "All caught up" empty state. Same data and actions; no backend change. Lovable tsc/prettier/vitest 38/38/build clean; headless checks of chips, search, filters and detail panel pass; desktop + 390px screenshots reviewed. |
| 15 Dec 2026 (23:00) | **Client decisions applied:** (1) Adzuna enabled locally with client's keys and terms confirmation; live run 434 fetched → 17 matched → 17 pending (agencies acceptable). Keys kept outside the repo. (2) One-click approval: Approve publishes immediately, no checklist dialog (migration `20261215000600`, PGlite test; checklist still validated if supplied, so `web/` keeps working). Needs stakeholder sign-off as it changes FR22/AC03/BR17. (3) Permanent delete of a person after access is off: new `delete-user` Edge Function (admin only, not self, 409 unless access off) + typed-email confirmation in People. Verified locally in headless Chrome, including 403 for a Fellow and 409 for an active user. Invites in local dev go to the local mail catcher (127.0.0.1:54324), not real inboxes. Tests: DB 29/29, pytest 103/103, Lovable vitest 38/38 + tsc/prettier/build clean, web tsc/eslint clean. Nothing committed, pushed or deployed. |
| 15 Dec 2026 (late) | **Lovable admin now covers the whole platform:** People tab (invite Fellows/admins via `invite-users`, per-address results, invitation status invited/joined from new admin-only `admin_list_people`, search/filters, role change and access off/restore with confirmation; self and last-admin protections in DB) and Settings tab (role categories + search keywords via `admin_upsert_role_family`; freshness, deadline buffer, link checks; **new** admin-configurable geography `target_regions` and `opportunity_types`, read by ingestion; defaults = agreed criteria; outside UK never selectable). Migration `20261215000500` (new function + 2 settings; revokes/grants; PGlite tests). `web/` settings page handles the list settings too. **Production readiness:** `docs/11_PRODUCTION_READINESS.md` (requirement checklist, exclusion list of all local test accounts, synthetic jobs, test sources and local terms approvals); new `production-baseline.test.mjs` proves migrations alone create no users, jobs, runs, enabled sources or terms approvals. **Tests:** DB 28/28, pytest 103/103, Lovable prettier clean / tsc OK / eslint 0 errors (10 pre-existing warnings) / vitest 38/38 / build OK, web tsc + eslint + next build OK. Headless walkthrough: 18 People/Settings steps PASS plus invite → email → set password → Fellow board → Joined. Edge Functions unchanged (Deno not installed; not re-checked). Nothing committed, pushed or deployed. |
| 15 Dec 2026 (night) | **Lovable admin completed for routine operation without Supabase/GitHub/code:** Sources tab (search, filters incl. Needs attention, on/off with terms confirmation, Settings dialog with JSON validation, Add Employer Board from an advert link, catalogue with research notes, 30-day per-source stats); Discovery Runs tab (history, per-source fetched/matched/new/skip reasons, failures with plain-English hints, auto-refresh); Run Discovery Now; Add Opportunity / Edit (only changed fields sent, so only those lock) / Remove from Board / Restore. Reuses existing RPCs: no new database functions. **Discovery:** schedule daily; 184 employer names probed, 98 boards found, 42 UK-relevant boards added (all off, terms unverified; migration 20261215000400); classifier fix excludes remote roles located only outside the UK (stricter, not looser); feasibility matrix for all 30 named sources in docs/10_SOURCE_FEASIBILITY.md. **Tests:** DB 25/25, ingestion pytest 102/102, Lovable vitest 34/34, tsc clean, eslint 0 errors; headless-browser walkthrough of every admin feature (local Supabase, local Edge Function). **Not tested:** GitHub dispatch from the Edge Function (no repo secrets), Adzuna/Reed (no keys). **Yield:** key-free sources give ~15 candidate roles per run before review; 30+ verified roles needs Adzuna/Reed. Nothing committed, pushed or deployed. |
