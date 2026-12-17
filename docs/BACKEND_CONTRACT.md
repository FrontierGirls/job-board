# Shared backend contract

Any frontend (the Next.js fallback in `web/`, or a replacement) talks to the same Supabase project through:
**Supabase Auth**, **PostgREST** (tables, one view, RPC functions) and two **Edge Functions**. There is no other API
and no duplicate database. Permissions are enforced in Postgres (RLS + `SECURITY DEFINER` functions), so a frontend
cannot grant itself access it should not have.

Use `@supabase/supabase-js` (or plain HTTP) with the project URL and the **anon / publishable key** only.
TypeScript types: `web/src/lib/backend/database.types.ts` (or regenerate with `supabase gen types`).

## Authentication

| Operation | Call |
|---|---|
| Sign in | `auth.signInWithPassword({ email, password })` |
| Sign out | `auth.signOut()` |
| Forgotten password | `auth.resetPasswordForEmail(email, { redirectTo: '<site>/auth/confirm?next=/set-password' })` |
| Set password (after invite/reset link) | `auth.updateUser({ password })` |
| Email links | `<site>/auth/confirm?token_hash=…&type=invite|recovery` → `auth.verifyOtp({ type, token_hash })`; default templates send `#access_token=…` to `<site>/auth/callback` → `auth.setSession(...)` |
| Who am I | `auth.getClaims()` then `from('profiles').select('id,email,full_name,role,status').eq('id', sub).single()` |

Sign-up is disabled; users are invited (see `invite-users`). `role` is `admin` or `fellow`; `status` is `active` or
`disabled` (disabled users can authenticate but every query returns nothing).

## Fellow operations (any active user)

### `fellow_jobs` (view): published, unexpired jobs, public columns only

Columns: `id, title, company, location, region, workplace_type, opportunity_type, seniority, role_family, description,
salary, apply_url, posted_at, deadline, eligibility_notes, sponsorship, source_attribution, published_at`.

```ts
supabase.from('fellow_jobs')
  .select('id,title,company,location,region,workplace_type,opportunity_type,role_family,salary,posted_at,deadline,source_attribution', { count: 'exact' })
  .or('title.ilike.*analyst*,company.ilike.*analyst*')   // search (strip , ( ) * % from user input)
  .eq('region', 'london')                               // london | north_west | uk_remote
  .eq('opportunity_type', 'internship')                 // job | internship | placement | fellowship | contract | freelance | apprenticeship | graduate
  .eq('workplace_type', 'remote')                       // onsite | hybrid | remote | unknown
  .eq('role_family', 'Business Analysis')
  .order('published_at', { ascending: false })
  .range(0, 19)
```

Apply links must open the employer/source page (`apply_url`) in a new tab. Show `source_attribution` (some sources
require it). Never show scores or internal notes: they are not available to Fellows anyway.

**`relevance_rank`** (added in `20261215000300_fellow_relevance_rank.sql`): integer, 1 = most relevant live role.
It is the order of the internal fit score (ties: newest first); the score itself is never exposed. Sort with
`.order('relevance_rank')` for "Most relevant" and `.order('published_at', { ascending: false })` for "Date added".

### `rpc('get_job_filter_options')` → `{ role_families: string[], regions: string[], opportunity_types: string[], workplace_types: string[] }`

Only values present on live jobs.

### Application tracking (FR23, added 15 Dec 2026: `20261215000200_application_tracking.sql`)

A Fellow records that they applied on the employer's site. Stores only user, job and time (no CV or
application content). Each Fellow sees only their own rows; admins have no read access.

| RPC | Arguments | Effect |
|---|---|---|
| `fellow_mark_applied` | `p_job_id` | Adds the role to the caller's list (idempotent). Only for roles currently in `fellow_jobs`; otherwise `P0002`. |
| `fellow_unmark_applied` | `p_job_id` | Removes it from the caller's list. |
| `fellow_my_applications` | none | `[{ job_id, applied_at, title, company, location, region, apply_url, deadline, is_open }]`, newest first. Closed roles stay listed with `is_open = false`. |

The `job_applications` table is readable (own rows only) but not writable by browser roles.

### Saved roles and account (16 Dec 2026: `20261216000800_saved_jobs_and_account.sql`)

A Fellow bookmarks roles to come back to, and can change their own display name. Same rules as application
tracking: only (user, job, time) is stored; each member sees only their own rows; admins have no read access;
the `job_saves` table is readable (own rows only) but not writable by browser roles.

| RPC | Arguments | Effect |
|---|---|---|
| `fellow_save_job` | `p_job_id` | Saves the role for the caller (idempotent). Only for roles currently in `fellow_jobs`; otherwise `P0002`. |
| `fellow_unsave_job` | `p_job_id` | Removes it from the caller's saved list. |
| `fellow_my_saved_jobs` | none | `[{ job_id, saved_at, title, company, location, region, apply_url, deadline, is_open }]`, newest first. Closed roles stay listed with `is_open = false`. |
| `update_my_profile` | `p_full_name` | Sets the caller's own `profiles.full_name` (whitespace collapsed, empty = null, max 100 characters). Cannot change email, role or status. |

### Listing details, application stages, reports, preferences and feedback (17 Dec 2026)

Migrations `20261217000100_extraction_and_duplicates.sql` and `20261217000200_fellow_engagement_and_insights.sql`.

- `fellow_jobs` gains public columns read from the advert's own words (unknown stays NULL / `'unknown'` / `{}`):
  `experience_min_years`, `experience_max_years` (int), `qualifications`, `languages` (text[]),
  `working_hours` (`full_time` | `part_time` | `unknown`),
  `employment_basis` (`permanent` | `fixed_term` | `contract` | `temporary` | `freelance` | `unknown`),
  `pay_min`, `pay_max` (numeric), `pay_currency` (ISO code), `pay_period` (`year` | `month` | `week` | `day` | `hour` | `unknown`).
  A day rate is stored as a day rate (`£600 per day`), never converted to an annual estimate.
- `fellow_my_applications()` now also returns `application_status` (`applied` | `interviewing` | `offer` | `unsuccessful`)
  and `status_updated_at`.
- `rpc('fellow_set_application_status', { p_job_id, p_status })`: the Fellow's own application only (mark it applied first).
- `rpc('fellow_report_job', { p_job_id, p_reason, p_note? })`: reason `broken_link` | `outdated` | `inaccurate` | `other`;
  live roles only; one open report per Fellow and role (a second one updates it). Adds the `fellow_report` review flag.
- `rpc('fellow_preference_options')` → `{ role_families, regions, workplace_types }` (enabled categories only).
- `rpc('fellow_set_preferences', { p_role_families, p_regions, p_workplace_types })`; read your own row from
  `fellow_preferences` (RLS: own row only).
- `rpc('fellow_rate_job', { p_job_id, p_rating, p_reason?, p_comment? })`: rating `good_fit` | `not_relevant`; reason
  (not relevant only) `too_senior` | `wrong_location` | `wrong_field` | `poor_advert` | `other`. Read your own from `job_feedback`.
- `job_reports`, `fellow_preferences`, `job_feedback`: RLS on, SELECT of own rows only, no browser writes.

## Admin operations (role = admin)

Admins can `select` from `jobs`, `job_events`, `sources`, `discovery_runs`, `discovery_run_sources`, `role_families`,
`app_settings`, and all `profiles`. They cannot write tables directly; every change is an RPC below. Each RPC raises
`42501 Administrator access required` for non-admins, and `22023`/`P0002` with a readable message for invalid input.

| RPC | Arguments | Effect |
|---|---|---|
| `admin_dashboard_summary` | none | Counts by status, flagged, live, last 7 days, sources, people, last run. |
| `admin_weekly_digest` | `p_since?` (timestamptz, default now − 7 days), `p_limit?` (1–50, default 10) | Read-only. Returns `fellow_jobs` rows (public columns) published since `p_since` and still live, best first (ordered by internal fit score, which is not returned). Feeds the human-reviewed weekly email/WhatsApp drafts (FR20). Added in `20261215000100_weekly_digest.sql`. |
| `admin_approve_job` | `p_job_id`, `p_checklist`, `p_note?` | `pending/rejected/archived/expired` → `published`. **One-click (migration 0600):** `p_checklist` `{}` or `null` publishes immediately, recording `verification = {method: 'admin_approval', checked_by, checked_at}`. A non-empty checklist `{employer_legitimate, application_link_works, role_is_live, deadline_valid, uk_eligible}` (each `'yes'|'uncertain'`; note required if any uncertain) is still validated, as the `web/` admin sends. Refuses past deadlines. |
| `admin_reject_job` | `p_job_id`, `p_note?` | → `rejected` (kept rejected by future runs). |
| `admin_archive_job` | `p_job_id`, `p_note?` | `published/pending` → `archived` (unpublish). |
| `admin_restore_job` | `p_job_id`, `p_note?` | `rejected/archived/expired` → `pending`. |
| `admin_update_job` | `p_job_id`, `p_changes` object of: title, company, location, region, workplace_type, opportunity_type, seniority, role_family, description, salary, apply_url, posted_at, deadline, uk_eligibility, eligibility_notes, sponsorship, internal_notes (`null`/`""` clears) | Edits; changed fields are locked against ingestion overwrite. Published jobs stay published. |
| `admin_create_job` | `p_job` (same fields; `title` and `apply_url` required; optional `source_url`) | New manual job in `pending`. Since migration `20261216000100` a trigger sets a manual job's `posted_at` to when it was added (any supplied `posted_at` is ignored) and removes the `unknown_posting_date` flag. Discovered jobs keep the source's date (NULL when unknown). |
| `admin_set_source_enabled` | `p_source_id`, `p_enabled`, `p_terms_confirmed` | Enabling requires a supported connector, valid config and confirmed terms. |
| `admin_upsert_priority_employer` | `p_employer` jsonb: `id?`, `name`, `aliases[]`, `careers_url`, `methods[]` (adzuna, reed, direct, careers_alert, manual), `adzuna_company`, `reed_keywords`, `direct_status`, `direct_source_key`, `alert_status`, `enabled?`, `notes` | Adds or edits a priority employer. Names (after removing legal endings) must not belong to another employer. Status becomes `untested` (or `not_configured` without Adzuna/Reed) and is never set to working by an admin; jobs are re-tagged. |
| `admin_set_priority_employer_enabled` | `p_id`, `p_enabled` | Switches an employer's searches and badge on or off; re-tags jobs. |
| `admin_delete_jobs` | `p_job_ids uuid[]`, `p_note?` | Deletes rejected, expired and removed (archived) roles from the admin portal (`20261216000700`): sets `jobs.hidden_at`/`hidden_by` and logs a `deleted` event. The rows stay, so discovery never re-adds them. Live roles are skipped. A deleted role that becomes pending or published again is un-hidden automatically. Returns `{deleted, skipped}`. Admin lists filter `hidden_at is null`. |
| `admin_delete_priority_employer` | `p_id` | Removes an employer from the priority list (`20261216000600`). Its roles are kept and only lose the tag. Returns `{name, untagged_jobs}`. |
| `admin_priority_coverage` | none | Per employer: `pending`, `published`, `total` jobs tagged, `latest_found_at`. |
| `admin_set_platform_enabled` | `p_connector`, `p_enabled`, `p_terms_confirmed` | Switches every board of one platform on or off. Switching on needs `p_terms_confirmed = true`, records the admin's terms check on each board it turns on, and skips (and reports) restricted or misconfigured boards. Returns `{connector, enabled, changed, already, skipped[]}`. |
| `admin_upsert_source` | `p_source` `{id?}` or `{key, name, connector, config, website?, attribution?, notes?, terms_status?}` | Create (disabled) or update a source. Employer connectors need config `board_token` / `company` / `organization` / `company_id`. |
| `admin_upsert_role_family` | `p_family` `{id?, name, job_titles[], match_terms[], search_terms[], enabled, sort_order}` | Create/update a role family. |
| `admin_update_setting` | `p_key`, `p_value` | Numbers: `freshness_days` (1–90), `deadline_buffer_days` (0–60), `missing_runs_before_expiry` (1–10), `link_recheck_days` (1–30), `max_jobs_per_source` (10–5000). Boolean: `link_check_enabled`. Lists (migration 0500): `target_regions` ⊆ `london`, `north_west`, `uk_remote`, `uk_other` (never `outside_uk`; default the agreed first three) and `opportunity_types` ⊆ the 8 job types (default all). Lists must be non-empty; stored de-duplicated in canonical order. |
| `admin_list_people` | none | Admins only (migration 0500). Rows `{id, email, full_name, role, status, created_at, invited_at, last_sign_in_at, invitation}` where `invitation` is `invited` (invite sent, never signed in), `joined` or `not_signed_in`. Reads `auth.users` timestamps only. |
| `admin_set_user_role` | `p_user_id`, `p_role` (`admin`/`fellow`) | Cannot remove the last admin. |
| `admin_set_user_status` | `p_user_id`, `p_status` (`active`/`disabled`) | Cannot disable yourself or the last admin. |
| `admin_request_discovery_run` | none | Queues a run (409-style error if one is queued/running). Normally called via `trigger-discovery`. |

Useful reads:

```ts
// Review queue (internal score order)
supabase.from('jobs').select('*, source:sources(name)').eq('status', 'pending')
  .order('fit_score', { ascending: false, nullsFirst: false })
// History of one job
supabase.from('job_events').select('*, actor:profiles(full_name,email)').eq('job_id', id).order('created_at', { ascending: false })
// Runs with per-source results
supabase.from('discovery_runs').select('*, sources:discovery_run_sources(*, source:sources(name))').order('requested_at', { ascending: false })
```

### Duplicates and insights (17 Dec 2026)

- **Duplicate detection** runs inside `ingest_upsert_jobs` (and `admin_create_job`). It compares the new role with live
  and pending roles by canonical application URL (`canonical_job_url`: no scheme, `www.`, tracking parameters or
  fragment), employer job IDs from ATS links (`job_external_refs`: Greenhouse, Lever, Ashby, SmartRecruiters, Workable,
  Workday, Reed, plus reference numbers stated in the advert), the employer (priority-employer aliases count as the
  same employer), title and description similarity, and location.
  - *Certain* (same link, same ATS ID, or same employer + same reference number): the new listing is stored as
    `rejected`, `closed_reason = 'duplicate'`, hidden, linked through `possible_duplicate_of`. It never enters review.
    Counted in run stats as `duplicates_linked`. Client decision, 17 Dec 2026.
  - *Possible* (same employer, compatible location, similar title/description): `pending` with the `possible_duplicate`
    flag and `duplicate_match` (`{ job_id, certainty, score, title_similarity, description_similarity, reasons[] }`).
- `rpc('admin_duplicate_details', { p_job_id })` → `{ match, job, existing, linked[] }` for the side-by-side view.
- `rpc('admin_resolve_duplicate', { p_job_id, p_is_duplicate, p_note? })`: `true` rejects, hides and links the role;
  `false` clears the flag and remembers the dismissal so the pair is not flagged again.
- `admin_update_job` accepts the listing-detail columns above (lists as JSON arrays). Pay fields lock as a group.
- `rpc('admin_list_reports', { p_include_resolved? })` → reports grouped by role (counts, reasons, notes; reporters are
  not identified). `rpc('admin_resolve_reports', { p_job_id, p_resolution, p_note? })`: `fixed` | `removed` | `no_issue`.
- `rpc('admin_insights', { p_days? })` → totals for the period (`roles_discovered` (excluding duplicates),
  `duplicates_linked`, `roles_approved`, `live_now`, `roles_saved`, `applications_recorded`, `interviews_secured`,
  `offers`, `unsuccessful`, `engaged_fellows`, `active_fellows`, `feedback_good_fit`, `feedback_not_relevant`,
  `open_reports`), `not_relevant_reasons`, `by_category[]` and 12 `weekly` buckets. Aggregates only.
- `rpc('admin_activity_log', { p_limit?, p_before?, p_include_system? })` → job events with the actor's name
  (newest first; system events only when asked).
- `rpc('admin_system_health')` → `{ ok, problems[], last_run, last_scheduled_success_at }`. Problems: `run_failed`,
  `sources_failed`, `run_stuck` (over 2 h), `schedule_missed` (no completed scheduled run in 30 h).
  (The Lovable admin no longer shows a banner for this; GitHub failure emails remain.)
- `rpc('admin_list_interviews')` → Fellows whose application is currently at `interviewing`: `user_id`, `full_name`,
  `email`, `job_id`, `title`, `company`, `apply_url`, `applied_at`, `interviewing_at`. Admin only. Fellows are told
  on the Privacy page that recording an interview shares it with administrators.
- `rpc('get_contact_info')` → `{ email, name }` or null: the Help/Privacy contact. Readable by anyone (shown before
  sign-in). `rpc('admin_set_contact_info', { p_email, p_name? })` sets it; an empty email removes it.
- `jobs.fit_score` measures **fit only** (0–100): role match 20, core category 15, training skills 20, level 15,
  experience asked for 10, location 10, UK eligibility 10, minus up to 15 for barriers (security clearance, PhD,
  another language). Freshness and deadlines are not part of it. `jobs.fit_breakdown` (jsonb, admin only, never in
  `fellow_jobs`) stores the points per part.

### Frontends using these operations

The Lovable admin uses only the operations above. Its People tab calls `admin_list_people`, `admin_set_user_role`,
`admin_set_user_status` and the `invite-users` Edge Function; its Settings tab calls `admin_update_setting` and
`admin_upsert_role_family` and reads `app_settings` / `role_families`. Earlier (15 Dec 2026) it added:
`admin_set_source_enabled`, `admin_upsert_source`, `admin_create_job`, `admin_update_job`,
`admin_archive_job`, `admin_restore_job`, plus table reads of `sources`, `discovery_runs` and
`discovery_run_sources`, and the `trigger-discovery` Edge Function. Migration
`20261215000400_employer_boards_and_source_research.sql` is data only: 42 employer boards (disabled,
terms unverified) and research notes on catalogue sources. Migration `20261216000200_greenhouse_employer_boards.sql` is data only: 98 more Greenhouse boards (off, unverified). Migration `20261216000400_platform_switch.sql` adds `admin_set_platform_enabled` (Admin → Sources → Platforms).

**Priority employers** (`20261216000500_priority_employers.sql`): table `priority_employers` (admins read it; writes only
through the functions above), `jobs.priority_employer_id` (set by a trigger when the job's company, normalised by
`normalise_employer_name()`, is one of an enabled employer's names; never in `fellow_jobs`), service-role functions
`ingest_record_priority_results(p_run_id, p_results)` (per-employer search results; `operational` only after a real search
returned that employer's adverts) and `ingest_api_usage(p_provider)` (calls in the last 1/7/30 days from
`discovery_run_sources.counts.api_calls`), and settings `adzuna_calls_per_run|day|week|month`. Discovery searches each
enabled employer on Adzuna with the documented `company` parameter and keeps only adverts whose company verifies; Reed
(when `REED_API_KEY` is set) by keyword with the same company check. Seeded: the 13 client-prioritised employers.

## Edge Functions (signed-in admin; send the user's access token)

`supabase.functions.invoke(name, { body })` adds the `Authorization` header automatically.

| Function | Body | Response |
|---|---|---|
| `trigger-discovery` | `{}` | `202 { run }`; `403` not admin; `409` already running; `502`/`500` GitHub not reachable/configured (run is marked failed with the reason). |
| `delete-user` | `{ user_id }` | Admin only. Permanently deletes the account and email from Auth (profile and application marks cascade; job history keeps the event with the actor cleared). Refuses yourself (400) and anyone whose access is still on (409): turn access off first. `{ deleted: { id, email } }`. |
| `create-access-link` | `{ type: 'invite', email, role?: 'fellow' \| 'admin', full_name? }` or `{ type: 'recovery', user_id }` | Admin only (checked with `is_admin()` in the function). Returns `{ type, email, link }`: a one-time link to `SITE_URL/auth/confirm?token_hash=…&type=…&next=/set-password`, made with Auth admin `generateLink`. Sends no email. The page verifies the token in the browser, so link previews cannot use it up. Single use; expires after `auth.email.otp_expiry` (24 h); a new link for the same person replaces the old one. `invite` refuses people who have joined (409 `already_registered`); `recovery` refuses people whose access is off (409). Never logs the link or token: one audit log line (actor, target, type). |
| `invite-users` | `{ emails: string[] \| string, role: 'fellow' \| 'admin', full_name?: string }` | `{ results: [{ email, status: 'invited' \| 'already_registered' \| 'invalid' \| 'error', message? }] }` (max 100 per call). |

## Status values

- Job `status`: `pending` → `published` | `rejected`; `published` → `archived` | `expired` | `rejected`; any closed → `pending` (restore).
- `review_flags`: `unknown_posting_date`, `unknown_deadline`, `uk_eligibility_unclear`, `location_unclear`,
  `possible_duplicate`, `link_unverified`, `link_broken`, `duplicate`, `uk_eligibility_from_advert`,
  `pay_period_inferred`, `pay_period_unclear`, `fellow_report`.
- `closed_reason`: `deadline_passed`, `missing_from_source`, `link_broken`, `archived_by_admin`, `duplicate`.
- Run `status`: `queued`, `running`, `completed`, `partial_failure`, `failed`.

## Replacing or removing the fallback frontend

Deploy the new frontend against the same Supabase URL and anon key, add its URL to Supabase Auth redirect URLs and
`SITE_URL`, then delete the `web/` Vercel project. Nothing in the database, ingestion or Edge Functions depends on `web/`.
