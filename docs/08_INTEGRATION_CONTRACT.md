# 08 · Frontend-to-backend integration contract (Lovable)

Maps every Lovable feature that needs backend support to the **existing** backend contract (`docs/BACKEND_CONTRACT.md`). Only two backend additions are proposed: `admin_weekly_digest` (FR20) and, if approved, a priority-employer field.

## 1. Global integration requirements

| Item | Requirement |
|---|---|
| Client | `@supabase/supabase-js` v2 (+ `@supabase/ssr` for cookie sessions under TanStack Start SSR). One browser client; one per-request server client. |
| Env vars | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (or publishable key). **Never** the service-role/secret key. |
| Types | Copy or regenerate `web/src/lib/backend/database.types.ts` (`supabase gen types typescript`). |
| Auth | Supabase Auth email + password, invite-only. Session must be present for every data call. Route guards are for convenience: **the database enforces permissions**. |
| Errors | PostgREST/RPC errors: `42501` → "You do not have permission"; `PGRST301/303` → "Session expired, sign in again"; `22023`/`P0002`/`55000` → show `error.message` (written for admins). Network failure → retry message. Reuse `web/src/lib/action-state.ts#errorMessage`. |
| Freshness | After any admin mutation, invalidate the React Query keys for jobs, dashboard and digest. |

## 2. Feature map

| # | Lovable component / route | Current data source | Table / view | API / function | AuthN | AuthZ | Request → Response | Error handling | Integration changes needed |
|---|---|---|---|---|---|---|---|---|---|
| 1 | **Login** (new route `/login`) | none | `auth.users`, `profiles` | `auth.signInWithPassword` | — | — | `{email,password}` → session; then `profiles.select('id,email,full_name,role,status').eq('id', sub)` | Generic "Email or password is incorrect"; `email_not_confirmed` → "Accept your invitation first" | New route; replaces the Fellow/Admin toggle with `role` |
| 2 | **Forgot / set password, invite callback** (new) | none | Auth | `resetPasswordForEmail(email,{redirectTo:'<site>/auth/confirm?next=/set-password'})`, `verifyOtp({type, token_hash})`, `setSession` for `#access_token`, `updateUser({password})` | link token | — | see BACKEND_CONTRACT §Authentication | Same message whether or not the account exists; expired link → `/login?error=link` | New routes (copy logic from `web/src/app/(auth)` and `auth/*`) |
| 3 | **Header: view switch** `routes/index.tsx:121-130` | `useState<View>` | `profiles.role` | (from #1) | required | Admin link only if `role='admin'` | — | — | Replace toggle with role-based nav + account menu (email, sign out) |
| 4 | **Fellow KPI cards** (Approved, Expiring soon, Priority partners) | derived from `SEED_JOBS` | `fellow_jobs` | `select('id', {count:'exact', head:true})` + `.lte('deadline', today+10)` | required | active member | counts | Show "—" on error | "Priority partners" needs decision #3 |
| 5 | **Fellow job list + search + filters** `index.tsx:168-247` | `filterJobs(SEED_JOBS)` | `fellow_jobs` | `from('fellow_jobs').select('id,title,company,location,region,workplace_type,opportunity_type,role_family,salary,posted_at,deadline,source_attribution,published_at',{count:'exact'}).or('title.ilike.*q*,company.ilike.*q*,description.ilike.*q*,location.ilike.*q*').eq(...).order(...).range(...)`; options from `rpc('get_job_filter_options')` | required | active member (view returns 0 rows otherwise) | → `{data: FellowJob[], count}`; options `{role_families, regions, opportunity_types, workplace_types}` | Empty state; error notice; sanitise search input (strip `, ( ) * % : " ' \`) as in `web/src/lib/format.ts#searchTerm` | Replace array with React Query; add **workplace** filter; deadline filter computed client-side |
| 6 | **Job card** `index.tsx:199-245` | `SEED_JOBS` fields | `fellow_jobs` | (from #5) | required | — | — | — | Remove **fit pill** (Fellow), status pill (Fellow), "AI summary" → description excerpt; map fields (§3) |
| 7 | **Detail drawer / page** `index.tsx:256-300` | `jobs.find(openId)` | `fellow_jobs` | `.select('*').eq('id', id).maybeSingle()` | required | — | → `FellowJob` or `null` | `null` → "No longer available" | Fetch by id; keep the Sheet design; remove verification badges for Fellows (or decision #4) |
| 8 | **Apply button** | `apply_url` (fake) | `fellow_jobs.apply_url` | — | required | — | — | — | Use real `apply_url`; `rel="noopener noreferrer"`; show `source_attribution` (source terms) |
| 9 | **Admin KPI cards** (Total discovered, Approved, Pending, Expiring soon) | derived | `jobs` | `rpc('admin_dashboard_summary')` → `{jobs_by_status, pending_flagged, live_on_board, published_last_7_days, expired_last_7_days, enabled_sources, fellows, admins, last_run}` | required | admin (RPC raises 42501) | jsonb | 42501 → redirect to `/jobs` | Map Total = Σ `jobs_by_status`; Approved = `live_on_board`; Pending = `jobs_by_status.pending`; Expiring soon = count of live jobs with deadline ≤ 10 days (extra `jobs` query) |
| 10 | **Admin job list / review** | `SEED_JOBS` | `jobs` (admin RLS) | `from('jobs').select('id,title,company,location,region,role_family,fit_score,review_flags,posted_at,deadline,first_seen_at,status,is_manual,source:sources(name)').eq('status', s).order('fit_score',{ascending:false,nullsFirst:false})` | required | admin (RLS returns 0 rows to others) | rows | — | Status filter values change (§3); show `review_flags` |
| 11 | **Approve** `index.tsx:236, 290` | `setStatus('Approved')` | `jobs`, `job_events` | `rpc('admin_approve_job',{p_job_id, p_checklist:{employer_legitimate, application_link_works, role_is_live, deadline_valid, uk_eligible}, p_note})` (each `'yes'|'uncertain'`) | required | admin | → updated `jobs` row | `22023` messages (missing item, uncertain without note, past deadline, already published) | **Add checklist dialog** (reuse `CHECKLIST` labels); refetch list |
| 12 | **Reject** `index.tsx:237, 291` | `setStatus('Rejected')` | `jobs`, `job_events` | `rpc('admin_reject_job',{p_job_id, p_note})` | required | admin | row | `22023` already rejected | Optional note field |
| 13 | **Archive / restore / edit / manual add** | — (missing) | `jobs` | `admin_archive_job`, `admin_restore_job`, `admin_update_job({p_job_id,p_changes})`, `admin_create_job({p_job})` | required | admin | row | allow-list errors | Option A: build; Option B: link to `web/` `/admin/jobs/[id]` |
| 14 | **Weekly drafts** `index.tsx:305-334`, `lib/jobs.ts:136-144` | all approved in memory | `jobs` | **NEW** `rpc('admin_weekly_digest',{p_since, p_limit:10})` → `[{id,title,company,location,region,workplace_type,opportunity_type,salary,deadline,apply_url,role_family,published_at}]` | required | admin | rows (≤ limit) | 42501; empty → "No roles published this week" | Feed results into existing `emailDraft`/`whatsappDraft` (adapt to DB fields); "Nothing is sent automatically" text stays |
| 15 | **Priority partner badge + sort** | `PRIORITY_EMPLOYERS` const | **none** | **Proposed (if approved)**: `sources.is_priority` or `employers` table, exposed as `fellow_jobs.is_priority_employer` | — | — | — | — | Drop or keep after decision #3; security test for the view change |
| 16 | **Verification badges** | `verified` const | `jobs.verification` (admin-only) | Admin: read `verification.checklist`. Fellow: **not available**; optional public boolean (plan P5-03) | required | admin for details | — | — | Admin-only unless decision #4 |
| 17 | **Discovery, runs, sources, users, settings** | — (missing) | `discovery_runs`, `sources`, `profiles`, `app_settings`, `role_families` | `functions.invoke('trigger-discovery')`, `functions.invoke('invite-users',{body:{emails,role}})`, `admin_set_source_enabled`, `admin_upsert_source`, `admin_set_user_role/status`, `admin_update_setting`, `admin_upsert_role_family` | required | admin | see contract | 409 "already running", 502 GitHub | Option A: build; Option B: `web/` |
| 18 | **Logout / account** | — | Auth | `auth.signOut()` | required | — | — | — | New account menu |

## 3. Data model mapping (Lovable `Job` ↔ `fellow_jobs` / `jobs`)

| Lovable field (`lib/jobs.ts`) | DB column | Mapping |
|---|---|---|
| `id: string` | `id uuid` | direct |
| `title`, `company` | `title`, `company` | `company` may be null → "Employer not stated" |
| `location: "London" \| "North West England" \| "UK Remote"` | `region`: `london` \| `north_west` \| `uk_remote` (+ `uk_other`/`outside_uk`/`unknown`, which never reach Fellows in practice) and free-text `location` | Label map as in `web/src/lib/backend/labels.ts#REGION_LABELS`; show `location` text when present |
| `type: "Full-time" \| "Internship" \| "Placement" \| "Fellowship" \| "Contract" \| "Freelance"` | `opportunity_type`: `job` \| `internship` \| `placement` \| `fellowship` \| `contract` \| `freelance` \| `apprenticeship` \| `graduate` | `job` → "Job" (not "Full-time": hours are not captured); add Apprenticeship, Graduate scheme |
| `family` (e.g. "AI & Automation") | `role_family` (13 agreed names, e.g. "AI Adoption & Implementation", "Automation") | Use DB values; filter options from `get_job_filter_options` |
| `fit: number` | `fit_score` (`jobs` only, admin) | **Admin views only** |
| `salary: string` | `salary` (nullable, stated only) | null → "Not stated" |
| `eligibilitySummary` | — | Derive: `SENIORITY_LABELS[seniority]` + `WORKPLACE_LABELS[workplace_type]`; or drop |
| `eligibility` | `eligibility_notes` (newline-separated sentences) + `sponsorship` | Render as list + sponsorship label |
| `postedDaysAgo: number` | `posted_at timestamptz` (nullable) | Compute; null → "Date not stated" (fallback `published_at`) |
| `deadlineInDays: number \| null` | `deadline date` (nullable) | Compute days; null → "Deadline not stated"; past deadlines never reach Fellows |
| `summary` ("AI summary") | — | Use the first ~240 chars of `description` (FR09 deferred) |
| `description` | `description` (plain text) | render with `white-space: pre-line` |
| `apply_url` | `apply_url` | direct |
| `is_priority_employer` | — | Decision #3 |
| `verified {employer, link, live}` | `verification.checklist` (`jobs`, admin), `link_status` | Admin only; Fellow decision #4 |
| `status: "Pending Review" \| "Approved" \| "Rejected"` | `status`: `pending` \| `published` \| `rejected` \| `archived` \| `expired` | Admin only. "Approved" = `published` |
| (none) | `workplace_type`, `seniority`, `source_attribution`, `published_at` | Add to UI (workplace filter is required by FR13; attribution by source terms) |

## 4. Frontend changes that are genuinely necessary

1. Supabase client, env vars, auth routes and guards (#1–3, #18).
2. Replace `SEED_JOBS` with queries and add a mapper (#5–7, §3).
3. Remove fit score / status / internal verification from Fellow views (#6, #7). **Compliance requirement.**
4. Checklist dialog for approval, plus reject note (#11, #12).
5. Workplace-type filter (#5, FR13).
6. Weekly drafts fed by the digest RPC (#14), subject to FR07/FR20 confirmation.
7. Local logo asset and a Vercel build preset (hosting).

Visual design, colours, typography, card layout, drawer and draft panels can stay as they are.
