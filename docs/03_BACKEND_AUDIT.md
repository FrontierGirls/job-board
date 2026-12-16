# 03 · Backend audit

**Short answer:** a substantial backend **is present in this directory**. It has a Supabase schema with RLS, an admin and ingestion API in SQL, a Python discovery engine with 11 connectors, two Edge Functions, and GitHub Actions workflows. It is well tested **offline** (116 automated tests pass). It has **never been deployed or run against a real Supabase project**, and the GitHub repository it would run from is empty. It is not connected to the Lovable frontend in any way.

No other backend repository is needed for the MVP. The developer guide mentions a possible earlier "existing Python ingestion engine" in the original repository. None was found locally, and the only matching GitHub repo (`bami25/gt-jobs-agent`) is empty. If an earlier engine exists elsewhere, ask its owner for it and compare (§9).

## 1. Component status

| Area | Exists? | Status | Evidence |
|---|---|---|---|
| Python scripts / orchestration | Yes | Complete; offline-tested; partially live-tested | `ingestion/frontier_ingest/run.py` |
| Job source connectors | Yes: 11 | 5 public boards live-verified this audit; 4 ATS + Adzuna + Reed only fixture-tested | `connectors/{ats,remote_boards,search_apis}.py` |
| API endpoints | Yes: PostgREST over Supabase (1 view, 1 Fellow RPC, 15 admin RPCs, 7 ingestion RPCs) + 2 Edge Functions | Complete; never served by a real Supabase | migrations `000300`, `000400`; `supabase/functions/` |
| Filtering | Yes | Complete; tested | `filters.py`, `classify.py` |
| Scoring | Yes (internal, optional) | Complete; tested; never exposed via `fellow_jobs` | `scoring.py`; DB test "public columns only" |
| Normalisation | Yes | Complete | `models.NormalisedJob`, `filters.evaluate` |
| Deduplication | Yes: within source (`unique(source_id, source_job_id)` + connector `dedupe`) and cross-source flag (`job_fingerprint`) | Complete; tested; no merging (as required) | schema `:189, :251`; `_find_possible_duplicate` |
| Verification | Link checks (HEAD/GET), 5-item admin checklist, verification status + JSON | Complete; tested | `links.py`; `admin_approve_job` |
| Expiry | Deadline passed; missing from complete boards after N runs; 404/410 links; never on fetch failure | Complete; tested | `000400` |
| Database connection | PostgREST client using service-role/secret key from env | Complete; never connected | `db.py` |
| Migrations | 5 files, append-only | Complete; applied only to PGlite in tests | `supabase/migrations/` |
| Authentication service | Supabase Auth (invite-only), `handle_new_user` trigger | Complete; hosted Auth settings not configured | schema `:57-77`; `config.toml` |
| Authorisation | RLS + `require_admin()` in every admin RPC + revoked default grants | Complete; tested (21 DB tests) | `000200`, `000300`, `000400` |
| Environment configuration | GitHub secrets (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADZUNA_*`, `REED_API_KEY`); Edge Function secrets (`GITHUB_TOKEN`, `GITHUB_REPO`, `GITHUB_REF`, `SITE_URL`, `ALLOWED_ORIGINS`) | **Documented, none set** | `docs/SETUP.md`; GitHub API: repo has 0 secrets |
| Scheduled workflows | Weekly cron + manual + admin dispatch | Complete; **never run** | `.github/workflows/discovery.yml` |
| Error handling | Per-source isolation of fetch errors; per-row isolation in `ingest_upsert_jobs`; stale-run recovery; dispatch failure recording | Mostly complete (see gap G1) | `run.py:104-110`; `000400:287-292` |
| Logging | Python `logging` to stdout, GitHub step summary table, run + per-source rows in DB, `job_events` audit trail; query strings never logged | Complete | `run.py`, `http.py:74-76` |
| Tests | 95 pytest cases + 21 PGlite DB tests | **All pass** | `09_TEST_REPORT.md` |
| **Weekly summary generation (FR07/FR20)** | **No** | **Missing** | no SQL function, no ingestion step, no Edge Function |
| **Priority employers** (Lovable feature) | **No** | Not in requirements | no column or table |

## 2. Data model (summary)

`profiles` (id, email, full_name, role admin|fellow, status active|disabled) · `app_settings` (key/value) · `role_families` (13; job_titles, match_terms, search_terms) · `sources` (connector, config, enabled, terms_status, attribution, last run) · `discovery_runs` (trigger, status queued→running→completed|partial_failure|failed, stats, error, github_run_url) · `discovery_run_sources` (per-source counts/errors) · `jobs` (listing fields; moderation fields `status`, `review_flags`, `fit_score`, `verification_status`, `verification`, `link_status`, `internal_notes`, `locked_fields`, `raw`; lifecycle timestamps) · `job_events` (history of every discovery, approval, edit, expiry, with actor).

Fellow-facing view `fellow_jobs`: 18 public columns, published and unexpired rows only, active members only.

## 3. Job lifecycle as implemented

```
ingest_upsert_jobs ──► pending ──admin_approve_job(checklist)──► published ──admin_archive_job──► archived
                         │                                          │                               │
                         ├─admin_reject_job──► rejected             ├─deadline passed / 404 / missing N runs──► expired
                         └─admin_archive_job──► archived            └─admin_reject_job──► rejected
rejected / archived / expired ──admin_restore_job──► pending
expired (missing_from_source | link_broken) + listed again ──ingest_upsert_jobs──► pending (reopened)
```

Rediscovery never changes `published`, `rejected` or `archived`, and never overwrites `locked_fields` (DB test "rediscovery keeps admin decisions and admin edits").

## 4. Connector status

| Connector | Type | Complete listing? | Secrets | Fixture tests | Live check (this audit, 15 Dec 2026) |
|---|---|---|---|---|---|
| Remotive | Public JSON | No | – | ✓ | ✓ fetched 11, matched 0 |
| Remote OK | Public JSON | No | – | ✓ | ✓ fetched 100, matched 0 |
| Himalayas | Public JSON | No | – | ✓ | ✓ fetched 199, matched 0 |
| We Work Remotely | RSS | No | – | ✓ | ✓ fetched 99, matched 0 |
| Arbeitnow | Public JSON | No | – | ✓ | ✓ fetched 500, matched 4 (all flagged) |
| Adzuna | REST, key | No | `ADZUNA_APP_ID/KEY` | ✓ | not run (no keys) |
| Reed | REST, key | No | `REED_API_KEY` | ✓ | not run (no key) |
| Greenhouse | Employer ATS | Yes | – (board token in config) | ✓ | not run (no employer boards configured) |
| Lever | Employer ATS | Yes | – | ✓ | not run |
| Ashby | Employer ATS | Yes | – | ✓ | not run |
| SmartRecruiters | Employer ATS | Yes | – | ✓ | not run |

**What the live yield means.** The five keyless boards returned 909 listings, and 4 passed the filters (London Customer Success, London Business Analyst, plus 2 with unclear location, one written in Dutch). The UK target of **30+ verified live roles** therefore depends on **Adzuna and Reed keys and on employer ATS boards** (e.g. UK employers on Greenhouse, Lever or Ashby). None of these are configured.

## 5. Gaps and defects found

| ID | Severity | Gap / defect | Location | Suggested fix |
|---|---|---|---|---|
| G1 | Medium | `process_source` only wraps `connector.fetch()` in try/except. An exception from `db.rpc("ingest_upsert_jobs")` or `ingest_reconcile_listing` (network blip, PostgREST error) propagates and **aborts the whole run** (marked failed, remaining sources skipped). This conflicts with "verify source failures are isolated". | `run.py:158-176` | Wrap the DB section per source; record the source as failed and continue |
| G2 | Medium | Reed `expirationDate` is stored as the application **deadline**. It may be the advert's expiry on Reed, the same issue the code already avoids for Himalayas `expiryDate`. Risk of wrong closing dates shown to Fellows. | `search_apis.py:116-127` | Validate with Reed docs and samples; if not a deadline, store it in `raw` only |
| G3 | Medium | **No weekly digest API** (FR20 / AC Email & WhatsApp templates). The Lovable UI expects one. | n/a | New migration: `admin_weekly_digest(p_since timestamptz, p_limit int default 10)`, admin-only, returns newly published live jobs ordered by internal score; plus PGlite tests |
| G4 | Low | Adzuna/Reed raise only when ≥3 calls all fail. With fewer than 3 search combinations, bad keys would look like "success, 0 jobs". (Default config makes ~20+ calls, so unlikely.) | `search_apis.py:93, 167` | Raise when all calls failed, regardless of count |
| G5 | Low | Classification rules are English-only (a Dutch-language Junior Consultant role matched). | `classify.py` | Add a language/country guard, or rely on review |
| G6 | Low | Fixtures were written from documentation, not captured responses. | `ingestion/tests/fixtures/` | Replace with trimmed real responses (the 5 public boards parsed live data fine) |
| G7 | Low | `database.types.ts` is hand-written. | `web/src/lib/backend/` | Regenerate after `supabase db push` |
| G8 | Info | Editing a **published** job (including `apply_url`) goes live immediately without re-verification. | `admin_update_job` | Decide: allowed (current) or require re-approval for `apply_url` changes |
| G9 | Info | `admin_approve_job` has no deadline-buffer check (a job closing in 2 days can be published; the checklist covers it). | `000300:111` | Optional: warn in UI |
| G10 | Info | Requirements list Arbeitnow as `arbeitnow.co.uk`; the code uses the real `arbeitnow.com` API. | reference data | None (code is correct) |

## 6. What is entirely missing (backend side)

1. A **deployed Supabase project** with migrations applied, Auth configured (signup off, redirect URLs, custom SMTP, email templates), and a first admin.
2. **Edge Functions deployed** with secrets.
3. **Code in GitHub** on the default branch, plus Actions secrets, so the cron and `workflow_dispatch` can run.
4. **Weekly digest function** (G3).
5. **API keys** for Adzuna and Reed, and **configured employer ATS boards**.
6. **Terms verification** for each source before enabling (all sources start disabled by design).

## 7. Invariants that hold (verified by tests)

Nothing auto-publishes · browser roles cannot write tables · Fellows see only `fellow_jobs` · scores, flags, notes and raw payloads are never exposed · ingestion functions are service-role only · new functions are not executable by default · rediscovery preserves decisions and edits · expiry only on proven closure.

## 8. Backend readiness verdict

The backend code satisfies most of the Must-have functional requirements **at the database and engine level**. What remains is mainly deployment and configuration, plus three code items: G1, G3, and the G2 validation. The biggest risk is not code quality. It is that **nothing has run end to end against real services**, and the handover date is tomorrow (16 Dec 2026).

## 9. If an earlier ingestion engine exists

The developer guide says to compare any earlier connectors with `ingestion/frontier_ingest/connectors/` and keep whichever matches live API responses better. No such code is present here. Ask the team whether a previous Notion-era engine exists, and which repository it lives in.
