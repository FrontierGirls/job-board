# 06 · Security and data protection audit

Scope: all code in this folder, local configuration, the matching GitHub repo (read-only API calls), and dependency manifests.
**Not done:** no testing against any production service; no Supabase project exists to test. No credential values were printed. A pattern scan for JWTs, `sb_secret_`/`sb_publishable_` keys, Stripe/GitHub/AWS tokens and inline passwords found **none** in the source.

## Summary

| Severity | Count | Headline |
|---|---|---|
| Critical | 0 | — |
| High | 4 | Git repo rooted at the home directory · Lovable has no auth and a public admin view · Lovable shows internal scores to Fellows · nothing has been tested against a real Supabase project |
| Medium | 6 | Default table privileges for future tables · Edge Function CORS `*` · fabricated listings in a possibly public Lovable app · published-job edits bypass re-verification · per-source DB errors abort runs · Reed deadline accuracy |
| Low | 8 | Login `next` open-redirect edge case · reset-link origin from headers · `http://` apply links allowed · `robots.txt` allows indexing · no CSP · Google Fonts CDN · beta Nitro runtime · public GitHub repo |

The **backend security design is strong**: RLS on every table, revoked default grants, `SECURITY DEFINER` admin RPCs that all call `require_admin()`, a narrow Fellow view, service-role-only ingestion functions, and 21 passing tests that simulate direct requests by anonymous, Fellow and disabled users. The high findings concern the **repository setup** and the **Lovable frontend**, not the database design.

## Findings

### High

| ID | Finding | Evidence | Impact | Remediation |
|---|---|---|---|---|
| H1 | **Git repository root is `/Users/admin` (home directory), with no commits.** | `git rev-parse --show-toplevel` → `/Users/admin`; `git status` lists `.ssh/`, `.zsh_history`, app config files, notebooks as untracked | A `git add -A`/`git add .` from the home directory, or an IDE "commit all", could push SSH keys, shell history and tokens to GitHub. The target repo is **public**. | Create a repository inside `frontier-job-board/` (`git init` there), or move the project. Consider removing the stray home-directory `.git` once you have confirmed nothing depends on it. **Do not commit from the home directory.** |
| H2 | **Lovable frontend has no authentication or authorisation.** The "Admin View" is a client toggle available to anyone. | `routes/index.tsx:121-130`; no auth code anywhere in `src/` | Harmless with mock data. If wired to real data **without** auth, anyone could see the admin UI (the database would still refuse admin RPCs and hide `jobs` from non-admins, because RLS is the real control). | Add Supabase Auth; guard admin routes by `profiles.role`; rely on DB checks as the source of truth. |
| H3 | **Internal fit score shown to Fellows** in the Lovable UI ("92% Match"). | `routes/index.tsx:206, 264` | Breaks FR10 and NFR Security ("no score … exposed to Fellows"). | Show the score only in admin views. The DB already never exposes it to Fellows, so a correctly wired Lovable board cannot show it. |
| H4 | **No security control has been verified on a real Supabase project.** Tests run in PGlite with stubbed Supabase roles. | `supabase/tests/harness.mjs:12-40`; no linked project | Hosted Supabase may differ (e.g. default privileges, the `authenticated` role's inherited grants, API settings, Data API exposure). | After `db push`, run manual test M10 (direct REST calls with a Fellow token) and the Supabase Security Advisor. |

### Medium

| ID | Finding | Evidence | Remediation |
|---|---|---|---|
| M1 | **Future tables get Supabase's default grants.** The security migration revokes privileges on *existing* tables and sets default privileges for *functions* only. A future migration that creates a table and forgets `enable row level security` would be readable and writable by `anon`/`authenticated`. | `20261214000200_security.sql:73-82`; `000400:470-471` | New migration: `alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;` plus a test. Keep the "every new table enables RLS" rule in `docs/DEVELOPER_GUIDE.md`. |
| M2 | **Edge Function CORS defaults to `*`** when `ALLOWED_ORIGINS` is unset. | `supabase/functions/_shared/http.ts:3` | Calls still need an admin bearer token, so risk is limited. Set `ALLOWED_ORIGINS` to the production frontend origin(s). |
| M3 | **Fabricated listings attributed to real employers** with links to other companies' careers sites, in an app that README says is live at `frontier-opportunity-compass.lovable.app` (not checked by this audit). | `lib/jobs.ts:36-97`; Lovable `README.md:54` | Reputational and NFR Accuracy risk. Restrict or unpublish the Lovable preview, or label it clearly as a prototype. Remove seed data from any build that uses real data. |
| M4 | **Edits to a published job go live without re-verification**, including the `apply_url`. | `admin_update_job` (`000300:252-362`) | Acceptable with trusted admins. Optionally require re-approval when `apply_url` changes, and show "edited since approval" in history (already logged in `job_events`). |
| M5 | **DB write failure in one source aborts the whole discovery run** (availability, not confidentiality). | `run.py:158-176` | Wrap the per-source DB section; mark that source failed and continue. |
| M6 | **Reed `expirationDate` used as the application deadline** (data integrity: Fellows may see a wrong closing date). | `search_apis.py:116-127` | Validate before enabling Reed. |

### Low

| ID | Finding | Evidence | Remediation |
|---|---|---|---|
| L1 | `safeNext()` accepts `/\evil.example`. Some browsers normalise `\` to `/`, making it a protocol-relative URL → open redirect after login. | `web/src/app/(auth)/actions.ts:8-12` (same pattern in `auth/confirm/route.ts:14`, `callback-handler.tsx:13`) | Also reject `\` and control characters, or resolve with `new URL(next, origin)` and compare origins. |
| L2 | Password-reset `redirectTo` is built from request `Origin`/`Host` headers. | `web/src/app/(auth)/actions.ts:32-34` | Mitigated by Supabase's redirect-URL allow-list. Use a configured `SITE_URL` env var instead. |
| L3 | `apply_url` accepts `http://` as well as `https://`; no domain checks. | `jobs.apply_url` CHECK; `admin_create_job` | Every job passes human review, so risk is low. Optionally warn on `http://` in the checklist UI. `javascript:` URLs are already impossible (regex). |
| L4 | Lovable `robots.txt` allows all crawlers; the board should be private. (`web/` sets `robots: noindex`.) | `frontier-opportunity-compass-main/public/robots.txt` | `Disallow: /` and a `noindex` meta tag. |
| L5 | No Content-Security-Policy in either frontend (`web/` has other security headers). | `web/next.config.ts:16-27` | Add a CSP allowing the Supabase origin. |
| L6 | Lovable loads Google Fonts from Google's CDN (visitor IPs go to Google; UK GDPR consideration). | `routes/__root.tsx:99-100` | Self-host fonts (e.g. `@fontsource`). |
| L7 | Lovable depends on `nitro 3.0.260603-beta` (a beta server runtime) and deprecated `recharts@2` / `eslint@9`. | `package.json` | Track updates; `recharts` is only used by the unused `chart.tsx`. |
| L8 | GitHub repo `bami25/gt-jobs-agent` is **public** and owned by a personal account. Requirements: "technical accounts … should be client-controlled". | GitHub API | Use a private repo under a Girls Talk organisation, or confirm that public is acceptable. No secrets are in code, so public is safe for the code itself. |

## Assessment by topic

| Topic | Status |
|---|---|
| Authentication | `web/`: Supabase Auth, invite-only (`enable_signup=false` locally; **hosted setting must also be turned off**), 10-char minimum password on the set-password form, uniform reset message (no account probing). Lovable: none. |
| Role-based access control | `profiles.role` admin/fellow, set only by admin RPC or the invite function, never from user metadata (tested). Last-admin protection. |
| Row Level Security | Enabled on all 8 tables; SELECT-only grants; admin-only policies; own-profile policy. Tested. |
| Unauthorised admin access | Every admin RPC calls `require_admin()`; Edge Functions check `is_admin()` with the caller's JWT. Tested for RPCs; Edge Functions untested. |
| Exposure of pending/rejected jobs | `jobs` invisible to Fellows; `fellow_jobs` filters `status='published'` and unexpired. Tested. |
| Exposure of internal scores | Not exposed by DB (tested). **Exposed by Lovable mock UI (H3).** |
| Hard-coded credentials | None found. |
| Secrets reachable from the browser | None. `web/` uses `NEXT_PUBLIC_` URL + anon key only; the service key is only in GitHub/Edge env. Lovable has no env vars yet. **When integrating, use only `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`.** |
| Environment variable handling | `.env*` git-ignored with `!.env.example`; `web/.env.example` warns against the service key; HTTP client never logs query strings (API keys). |
| Input validation | DB: CHECK constraints on every enum, allow-listed editable fields, URL scheme check, setting ranges, JSON shape checks. `web/`: UUID checks on route params, PostgREST-safe search term sanitiser. |
| Unsafe external URLs | Only `http(s)` stored; links open with `noopener`. See L3. |
| XSS | No `dangerouslySetInnerHTML` in app code (only the unused shadcn `chart.tsx` with CSS variables). Job descriptions are converted HTML→text during ingestion and rendered as text (React escaping). |
| Database permissions | Default EXECUTE revoked for all functions; explicit grants; ingestion RPCs service-role only (tested). See M1 for tables. |
| Personal data | Email, optional name, role, status. No CVs or programme data. Invite flow stores only email (+ optional name). Client approval of privacy scope, a privacy notice and retention rules are **outstanding**. |
| Dependency security | `npm audit`: `web/` 0, `supabase/tests` 0, Lovable 0 (audited with npm-resolved versions, since npm cannot read `bun.lock`). Python: only `httpx` (no pip-audit tool available; not audited). |
