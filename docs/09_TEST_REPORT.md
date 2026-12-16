# 09 · Test and run report

**Date:** 15 December 2026 · **Machine:** macOS (Darwin 25.5), Node v25.6.0, npm 11.8.0, Python 3.14.6 (CI uses 3.12)
**Not available:** Bun (Lovable's package manager), Deno, Supabase CLI, a linked Supabase project, the Chrome browser extension.

Every result below comes from a command run during this audit. Nothing listed as "not run" has been executed.

## 1. Summary

| # | Check | Command | Result |
|---|---|---|---|
| 1 | Ingestion unit/fixture tests | `python -m pytest -q` (scratch venv, `requirements-dev.txt`) | ✅ **95 passed** |
| 2 | Database security/RLS/moderation tests (PGlite) | `cd supabase/tests && npm install && npm test` | ✅ **21 / 21 passed** |
| 3 | `web/` lint | `npm ci && npm run lint` (placeholder public env, as in CI) | ✅ clean |
| 4 | `web/` TypeScript | `npm run typecheck` | ✅ clean |
| 5 | `web/` production build | `npm run build` | ✅ success, 19 routes |
| 6 | Lovable unit tests | `npx vitest run` | ✅ **8 / 8 passed** (7 on seed data, 1 routing) |
| 7 | Lovable TypeScript | `npx tsc --noEmit` | ✅ clean |
| 8 | Lovable production build | `npx vite build` | ✅ success (`.output/` + `wrangler.json`, **Cloudflare Worker target**) |
| 9 | Lovable lint | `npx eslint .` | ❌ **188 problems**: 182 `prettier/prettier` errors (index.tsx 96, jobs.ts 76, jobs.test.ts 6, __root.tsx 4) + 6 `react-refresh` warnings. Formatting only. |
| 10 | Lovable dev server | `npx vite dev --port 5180` + `curl` | ✅ `GET /` → 200; SSR HTML shows Fellow view with the 3 "Approved" seed jobs; ❌ logo asset URL → **404**; no API/network calls |
| 11 | Live connector dry run (no DB) | `python -m frontier_ingest --offline --dry-run --no-link-check --sources remotive,remoteok,himalayas,weworkremotely,arbeitnow` (generic User-Agent) | ✅ all 5 sources succeeded; **909 fetched → 4 matched**; 12 s |
| 12 | Dependency audit | `npm audit` (web, supabase/tests; Lovable via an npm-generated lockfile in scratch) | ✅ 0 vulnerabilities in each |
| 13 | Secret pattern scan | `grep` for JWTs, `sb_secret_`, `sk_`, `ghp_`, `AKIA`, inline passwords | ✅ none found |
| 14 | GitHub state (read-only API) | `gh repo view`, `gh api …/actions/secrets` | `bami25/gt-jobs-agent`: **public, empty, no branches, 0 secrets** |
| 15 | Supabase connectivity | — | ⛔ **not run**: no linked project, no URL/keys in the environment |
| 16 | Edge Functions typecheck / execution | — | ⛔ **not run**: Deno and Supabase CLI not installed |
| 17 | GitHub Actions workflows | — | ⛔ **not run**: repo empty |
| 18 | Browser walkthrough (click-through, mobile/desktop) | Chrome extension | ⛔ **not run**: extension not connected; replaced by code reading + curl |
| 19 | Adzuna, Reed, Greenhouse, Lever, Ashby, SmartRecruiters live | — | ⛔ **not run**: no keys or employer boards configured |
| 20 | End-to-end (login → review → publish → Fellow sees) | — | ⛔ **not run**: nothing deployed |
| 21 | Python dependency audit | — | ⛔ not run (`pip-audit` not installed; single dependency `httpx`) |

## 2. Details

### 2.1 Ingestion (pytest)
95 passed. These are 34 test functions, some parametrised, across connectors (fixtures), classification, filters, scoring, links and the pipeline with a fake DB. Fixtures were written from provider documentation, not captured responses. The live dry run (2.6) is the only evidence against real data.

### 2.2 Database (PGlite)
21/21 passed. Covers: pending-only ingestion; idempotent re-ingestion; anon and Fellow denied on tables and admin RPCs; Fellow view shows only published/unexpired/public columns; approval needs a complete checklist and notes for "uncertain"; rediscovery preserves decisions and locked fields; edit, manual add, archive, restore; deadline expiry; missing-from-source expiry only for complete boards after N runs; 404/410 link expiry; discovery-run queueing and stale recovery; source enable needs terms; user role/status changes and last-admin protection; disabled users lose access.
Caveat: PGlite emulates Supabase roles (`anon`, `authenticated`, `service_role`) and `auth.uid()`. It is not hosted Supabase.

### 2.3 `web/`
Lint, typecheck and build pass with placeholder public env values (same as CI). The pages were **not rendered** against data in this audit, because there is no backend.

### 2.4 Lovable
- `npm install --no-package-lock` was used because `bun` is not installed, so versions may differ slightly from `bun.lock`.
- Tests: `jobs.test.ts` checks seed data and helper functions; `app-routing.test.tsx` renders the route. These tests do not involve a backend.
- Build output is a Cloudflare Worker bundle. A Vercel deploy needs a configuration change.
- ESLint fails only on Prettier formatting.

### 2.5 Lovable runtime behaviour (dev server)
- `GET /` returned 200, with server-rendered HTML containing "Opportunities for Fellows" and only the three seed jobs whose status is "Approved".
- A second request returns identical content. State is created per page load from `SEED_JOBS`, so admin changes cannot survive a refresh (confirmed in code at `routes/index.tsx:75`).
- The logo `src` points to a Lovable CDN path (`/__l5e/…`), which returned 404 on localhost.
- No `fetch`/XHR code exists in `src/`. Only static assets and Google Fonts are requested.

### 2.6 Live connector dry run (public sources, no database, no writes)

| Source | Fetched | Matched |
|---|---|---|
| Remotive | 11 | 0 |
| Remote OK | 100 | 0 |
| Himalayas | 199 | 0 |
| We Work Remotely | 99 | 0 |
| Arbeitnow | 500 | 4 |
| **Total** | **909** | **4** |

The 4 matches (titles only): "Customer Success Manager, Scaled Team" (London), "Business Analyst, RevOps" (London, hybrid), a Dutch-language "Junior Consultant" role (location unclear), and "Business Analyst – Strategy" (location unclear). All had review flags.
**Interpretation:** parsers handle the current live formats of all five public APIs. Without Adzuna, Reed and UK employer ATS boards, yield is far below the 30-role target.
The run used a generic User-Agent, not the project's default (which names the fellowship), to avoid sending project details from this machine.

## 3. Defects found by testing

| ID | Defect | Severity | Source |
|---|---|---|---|
| T1 | Lovable ESLint fails (182 formatting errors) | Low | check 9 |
| T2 | Lovable logo 404 outside Lovable hosting | Medium | check 10 |
| T3 | Lovable admin decisions do not persist | High (functional) | check 10 + code |
| T4 | Very low live yield from keyless sources (4/909); one non-English match | Medium | check 11 |
| T5 | Lovable build targets Cloudflare, not Vercel | Medium | check 8 |

## 4. Side effects of this audit

Created only git-ignored build/dependency artifacts: `node_modules/` in `supabase/tests`, `web` and the Lovable folder; `web/.next/`, `web/next-env.d.ts`; Lovable `.output/` and `.wrangler/`. The Python venv and scripts live in the session scratchpad. **No source file was modified, no migration applied, nothing deployed, nothing committed.** Dev servers were stopped.
