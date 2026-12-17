# Acceptance tests and requirement traceability

Automated: `supabase/tests` (database, 21 tests), `ingestion/tests` (95 tests), `ci.yml` (all suites + web build).
Manual: the handover script below, run against the real deployment. Record genuine results; never fill in numbers
that were not observed (e.g. the 30+ verified live roles target).

## Functional requirements

| ID | Requirement | Where | Evidence |
|---|---|---|---|
| FR01 | Retrieve from configured, permitted sources; keep source ids and attribution | `ingestion/frontier_ingest/connectors/`, `sources` table | `test_connectors.py`, `test_pipeline.py` |
| FR02 | Filter by role family, geography, seniority, freshness, deadline, eligibility; flag uncertainty | `classify.py`, `filters.py` | `test_classify.py`, `test_filters.py` |
| FR03 | No duplicates on repeat runs; flag cross-source duplicates without merging | `ingest_upsert_jobs`, `unique(source_id, source_job_id)`, `_find_possible_duplicate` | DB: "repeat ingestion creates no duplicates…" |
| FR04 | Original application links, source dates, eligibility; unknowns blank + flagged | connectors, `filters.py` | `test_connectors.py` (Greenhouse updated_at, Adzuna predicted salary, Himalayas expiry), `test_filters.py` |
| FR05 | Persist in Supabase; new = pending; rediscovery keeps decisions | `ingest_upsert_jobs` | DB: "rediscovery keeps admin decisions and admin edits" |
| FR06 | Admin review, approve/publish, reject; history | `admin_*` RPCs, `job_events`, `/admin/jobs/[id]` | DB: approval tests; manual M3–M5 |
| FR07 | Weekly email drafts | **Out of scope** (client drafts manually) | n/a |
| FR08 | Detect verified closed/expired roles and hide; source errors never expire | `ingest_expire_past_deadlines`, `ingest_reconcile_listing`, `ingest_record_link_check` | DB: expiry tests; `test_pipeline.py` failing-source test |
| FR09 | AI summaries | Deferred (post-MVP, no paid LLM) | n/a |
| FR10 | Internal relevance score, never exposed or auto-publishing | `scoring.py`, `fellow_jobs` view | DB: "public columns only" |
| FR11 | Auto-discover new sources | Not built (Could have) | n/a |
| FR12 | Login, logout, password reset; invite-only | `(auth)` pages, `auth/*` routes, Supabase Auth | Manual M1, M2, M9 |
| FR13 | Fellows browse/search/filter published live jobs | `/jobs`, `fellow_jobs`, `get_job_filter_options` | Manual M6 |
| FR14 | Job detail + apply via original link; no CVs | `/jobs/[id]` | Manual M6 |
| FR15 | Edit, manual add, archive/unpublish; changes appear promptly | `admin_update_job`, `admin_create_job`, `admin_archive_job` | DB tests; manual M4, M5 |
| FR16 | Manage sources, enable/disable connectors | `/admin/sources`, `admin_set_source_enabled`, `admin_upsert_source` | DB: sources test; manual M7 |
| FR17 | Trigger discovery; see queued/running/completed/partial/failed + errors | `trigger-discovery`, `/admin/runs` | DB: runs test; `test_pipeline.py`; manual M8 |
| FR18 | Weekly scheduled discovery via GitHub Actions | `.github/workflows/discovery.yml` | Manual M8 (scheduled run log) |
| FR19 | Invite/manage Fellow access | `invite-users`, `/admin/users`, `admin_set_user_*` | DB: users test; manual M9 |
| FR20 | Best 8–10 for email/WhatsApp | **Out of scope** (client drafts manually; All jobs → Published lists recent approvals) | n/a |
| FR21 | Replaceable frontend over a documented backend | `docs/BACKEND_CONTRACT.md`, `database.types.ts` | Review |
| FR22 | Verify employer, link, listing, eligibility before publishing; keep verification status | approval checklist (`admin_approve_job`), link checks, `verification` | DB: checklist test; manual M4 |
| FR23 | Saved jobs / tracking / recommendations | Saved roles (0800); application stages Applied/Interviewing/Offer/Unsuccessful, reports, preferences, feedback (`20261217000200`); recommendations = preferred roles first | DB: `engagement.test.mjs`; browser journey (local) |

## Non-functional

| NFR | How it is met | Check |
|---|---|---|
| Security | RLS on every table; client writes only via admin RPCs; service key only in GitHub/Supabase; security headers | DB tests (anon/fellow denial); manual M10 |
| Accuracy | No invented dates/salaries; unknowns flagged; posting vs update dates separate | Ingestion tests |
| Reliability / recoverability | Per-source isolation; partial-failure status; stale-run recovery; idempotent reruns | `test_pipeline.py`; DB runs test; manual M8 (run twice) |
| Performance (< 15 min) | Paced API calls, capped listings, parallel link checks | Record actual durations on Discovery runs |
| Maintainability | Sources, role families and rules configurable in the admin portal | Manual M7 |
| Cost (< £10/month) | Free tiers; no LLM | `docs/SETUP.md` cost table, to be confirmed with the client |
| Usability / accessibility | Responsive layout, labelled forms, keyboard focus, aria-live messages, loading/empty/error states | Manual M6 on mobile + keyboard-only pass |
| Privacy | Email, optional name and role only | Review `profiles` table |
| Source compliance | Sources disabled until terms confirmed; attribution displayed; rate limits respected | Manual M7 |

## Manual handover script (run on the deployed site)

Use one admin account and one Fellow account (a second browser or private window).

- **M1 Sign-in / sign-out**: admin signs in → lands on Admin overview; signs out → back to sign-in. Visiting `/admin` signed out redirects to sign-in.
- **M2 Fellow cannot reach admin**: Fellow visits `/admin` → redirected to the job board. Nav has no Admin link.
- **M3 Discovery**: enable at least two sources (one employer board if possible) → Run discovery now → run goes Queued → Running → Completed/Partial; per-source counts visible; GitHub log link works.
- **M4 Review and publish**: open a pending job → automated checks shown → open link → answer checklist (try one "Uncertain" without a note: refused; add a note: accepted) → Fellow sees the job.
- **M5 Edit, archive, reject, restore**: edit a published job's closing date → Fellow sees new date. Archive it → disappears for the Fellow. Restore → pending. Reject another job.
- **M6 Fellow experience** (desktop and phone): search, filter by location/role family/type/workplace, sort by closing date, open details, "Apply on employer site" opens the employer page in a new tab. No scores or internal notes anywhere.
- **M7 Sources**: try enabling a source without ticking the terms box (refused); add an employer board; disable a source.
- **M8 Safe rerun**: run discovery again immediately after M3 completes → no duplicate jobs; the rejected job stays rejected; the edited closing date is unchanged.
- **M9 People**: invite a Fellow (email arrives via custom SMTP) → accept → set password → sign in. Use "Forgotten your password?" → reset works. Turn off their access → they see nothing; restore.
- **M10 Direct-request security** (developer): with a Fellow's access token, call `rest/v1/jobs?select=*` (expect `[]`), `rest/v1/rpc/admin_approve_job` (expect 403-style error), and `rest/v1/fellow_jobs?select=fit_score` (expect column error).

## Pilot targets (from the original requirements; record actual results)

| Target | Actual | Notes |
|---|---|---|
| 30+ verified live roles by handover | | |
| ≥ 80% of sampled roles rated relevant | | Sample size and method: |
| Human verification < 15 min/week | | |
| Weekly operating time < 45 min | | |
| Two pilot updates with volunteers | | |
| 95% successful scheduled runs | | Once scheduling is enabled |

## Added 17 Dec 2026

| Area | Code | Tests |
|---|---|---|
| Duplicate detection (aliases, canonical links, ATS IDs, reference numbers, descriptions, locations); certain duplicates linked, uncertain shown side by side | `20261217000100_extraction_and_duplicates.sql`, `duplicates.tsx` | `duplicates.test.mjs`; browser compare dialog (local) |
| Extraction: experience, seniority, qualifications, UK remote eligibility, languages, hours and basis, pay vs day rates | `ingestion/frontier_ingest/extract.py`, `classify.py`, `filters.py` | `test_extract.py`, `test_filters.py` |
| Fit score based only on how closely a role fits, with a per-part breakdown for admins | `ingestion/frontier_ingest/scoring.py`, `job-ui.tsx` | `test_filters.py`; `duplicates.test.mjs` (breakdown not exposed) |
| Editable weekly email/WhatsApp drafts (saved in the browser, Reset, Copy) | `drafts.tsx`, `routes/admin.tsx` | browser `round2.mjs` (local) |
| Apply separated from "I've applied"; Interviewing tab; admins see Fellows interviewing | `applications.tsx`, `routes/jobs.tsx`, `admin_list_interviews` | `engagement.test.mjs`; browser `round2.mjs` |
| Standard locations ("London + 5 more"), Full time / Part time, progressive loading | `lib/jobs.ts`, `job-ui.tsx`, `review-list.tsx` | `jobs.test.ts` |
| Help and Privacy pages, admin-set contact, footer links, show-password on sign-in | `routes/help.tsx`, `routes/privacy.tsx`, `get_contact_info` | `engagement.test.mjs`; browser `round2.mjs` |
| Admin insights, activity log, reports, discovery health | `20261217000200_fellow_engagement_and_insights.sql`, `insights.tsx` | `engagement.test.mjs`; browser journey (local) |

