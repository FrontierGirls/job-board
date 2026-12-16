# 11. Production-readiness checklist

Prepared 15 Dec 2026, before any deployment. Nothing here has been deployed, and no production data exists.
Tick each box during go-live, and record who ticked it and when. "Verified locally" means the check was run
against the local Supabase stack and Lovable dev server (see `docs/09_TEST_REPORT.md` and `IMPLEMENTATION_STATUS.md`).
It does not mean the check was run in production.

## A. Production starts from migrations only (no local data)

Production is built **only** by `npx supabase db push` from `supabase/migrations/`. Never dump, copy or restore the
local Docker database into production. The test `supabase/tests/production-baseline.test.mjs` proves that a database
built from the migrations alone:
- has no users, jobs, applications or discovery runs;
- has no enabled sources;
- has no recorded terms checks;
- has only the internal `manual` source marked permitted (it holds admin-entered roles and can never be enabled);
- has no test-named sources or categories;
- has the agreed default settings.

### A1. Exclude these local-only items (they exist only in the local Docker database)

| Kind | Local items | Production action |
|---|---|---|
| Test accounts | `admin@example.org`, `fellow@example.org` (credentials in git-ignored `LOCAL_TEST_ACCOUNTS.local.md`); invitation tests: `invitee.one`, `.two`, `.three`, `.four`, `.five`, `invitee.admin`, `invitee.admin2` (all `@example.org`) | Do not create them. Invite real people from People → Invite. Do not commit or upload `LOCAL_TEST_ACCOUNTS.local.md`. |
| Synthetic opportunities | "AI Adoption Associate (LOCAL TEST)", "Automation Analyst (LOCAL TEST 2)", "One-click Approval Test (LOCAL TEST 3)" (manual, Example Org, example.org links) | None: they are not in any migration. Never use Lovable `SEED_JOBS` outside tests (rule 12). |
| Local test approvals of real roles | Carwow "Business Analyst, RevOps" published; Pigment role restored to pending; 1 `job_applications` row for the test Fellow | None. Production review starts empty, and every role is reviewed again by Demola. |
| Test sources | `greenhouse-typo-test` "Typo Test Board (LOCAL)"; `ashby-ramp` "Ramp" (added through the UI during testing) | Not in migrations. Add Ramp later only if wanted, through Add Employer Board. |
| Temporary terms approvals (local only) | Enabled and marked permitted for local development: public boards `arbeitnow`, `himalayas`, `remoteok`, `remotive`, `weworkremotely`; employer boards `greenhouse-monzo`, `ashby-writer`, `ashby-n8n`, `smartrecruiters-wise`, `smartrecruiters-version1` (plus `greenhouse-typo-test`); `adzuna` (enabled locally 15 Dec on the client's instruction; 17 Adzuna roles pending locally) | **Do not carry over.** Every source starts disabled with terms `unverified` in production. Demola (or a designated admin) re-reads each source's terms and enables it in Sources, which records who confirmed the terms and when. |
| Test category | "LOCAL TEST Category" (off) | Not in migrations. |
| Test settings changes | `freshness_days`, `target_regions` and `link_check_enabled` were changed and restored during testing | Production starts with migration defaults: 18 days, 7-day buffer, London / North West / UK-remote, all 8 types. |
| Local run history | 9 discovery runs | None. |
| Local secrets | scratch files `local-supabase.env`, `ingest-local.env`, `functions.env` (outside the repo) | Never reuse local keys. Production keys are created in the production project. |

- [ ] Confirm that `git status` shows no `*.local.md`, `.env*` or `supabase/.temp` files staged.
- [ ] After `db push`, run the SQL in `docs/SETUP.md` §3 to make the first real administrator. Do not create example.org users.
- [ ] Run this baseline check in the production SQL editor once, before inviting anyone. It must return zero rows except `manual`:
  `select key, enabled, terms_status from sources where enabled or terms_status = 'permitted';`

## B. Confirmed system requirements (Must / Should / Could have)

| ID | Requirement | Ready locally | Production check before go-live |
|---|---|---|---|
| FR01 | Genuine roles from permitted sources | Yes: 11 connectors and 42 employer boards, tested live and offline | [ ] Enable only the sources whose terms Demola has checked; run discovery; inspect run history |
| FR02 | Filter by family, geography, seniority, freshness, deadline | Yes (pytest); now admin-configurable in Settings with agreed defaults | [ ] Settings tab shows 18 days, 7 days, London / North West / UK-remote, all types |
| FR03 | No duplicates across runs | Yes (PGlite) | [ ] Run discovery twice; the new count on the second run is ~0 |
| FR04 | Original links, source dates, stated eligibility | Yes | [ ] Spot-check 5 roles against employer pages |
| FR05 | Persist in Supabase; new = pending | Yes | [ ] All new roles appear in Review as pending |
| FR06 | Review, approve, reject | Yes: Approve publishes in one click (migration 0600) | [ ] Approve 1 role; a Fellow sees it immediately |
| FR08 | Hide verified closed roles | Yes (PGlite: 404/410 and complete-board rules) | [ ] Check after the 2nd daily run |
| FR10 | Internal scoring, never shown to Fellows | Yes (`fellow_jobs` test; Fellow UI never renders scores) | [ ] Check Fellow network responses contain no `fit_score` |
| FR11 | Auto-discover new sources | Not built (Could have). Manual research in `10_SOURCE_FEASIBILITY.md` | n/a |
| FR12 | Login, logout, password reset | Yes locally (invite → set password → board verified 15 Dec) | [ ] Custom SMTP set; reset email arrives from the production domain |
| FR13 | Browse, search, filter, sort | Yes | [ ] Check on a phone |
| FR14 | Details + apply via employer link | Yes | [ ] Apply opens the employer page in a new tab |
| FR15 | Edit, add, archive, restore roles | Yes | [ ] Edit one field; rerun discovery; the edit is kept |
| FR16 | Manage sources | Yes: switch with terms confirmation, settings, add employer board | [ ] Enabling asks for the terms confirmation |
| FR17 | Manual discovery + status | Yes locally up to dispatch; GitHub dispatch not configured locally | [ ] Edge Function secrets `GITHUB_TOKEN`, `GITHUB_REPO` set; Run Discovery Now → run completes |
| FR18 | Scheduled discovery (Actions) | Workflow ready, daily 06:17 UTC | [ ] Repo secrets `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (+ `ADZUNA_*`, `REED_API_KEY` if used); first scheduled run succeeds |
| FR19 | Invite / manage Fellow access | Yes: People tab (invite, status, role, access); journey verified locally | [ ] `SITE_URL` secret = production Lovable URL; Auth redirect URLs include `/auth/callback` and `/auth/confirm`; custom SMTP; invite one real Fellow first |
| FR21 | Replaceable frontend on a documented contract | Yes: Lovable and `web/` both use only `BACKEND_CONTRACT.md` | [ ] Only `VITE_SUPABASE_URL` and the publishable/anon key in the frontend host |
| FR22 | Verification before publishing | **Changed by client decision (16 Dec):** the five-question checklist is removed from the admin flow; the administrator's Approve is the verification and is recorded (who, when). Agencies acceptable. | [ ] Stakeholders confirm this replaces the workbook's approval checklist (AC03, BR17) |

Proposed / post-MVP rows, which still need stakeholder confirmation: FR07 and FR20 (weekly drafts: built and human-reviewed, no
sending), FR09 (deferred), FR23 (application tracking: partly built, Fellow-only data).

## C. Non-functional and acceptance checks

| Area | Check before go-live |
|---|---|
| Security (NFR03, AC15) | [ ] Sign-ups disabled in production Auth. [ ] The service-role key appears only in GitHub secrets and Supabase. Search the built frontend bundle for it: no match. [ ] A Fellow cannot open `/admin?tab=people` or `settings` (verified locally). [ ] No RLS write policies for browser roles (PGlite test). |
| Privacy (NFR09, BR21) | [ ] Stakeholders confirm minimal data: email, optional name and role only. Invitation status comes from Auth timestamps; no CVs. |
| Accuracy (NFR04) | [ ] No synthetic roles (section A). Unknown dates and deadlines are shown as unknown. |
| Source compliance (NFR12) | [ ] Each enabled source has a terms check recorded by a real admin in production. |
| Cost (NFR06, BR13) | [ ] Supabase free tier, GitHub Actions free minutes, frontend host and SMTP provider confirmed at < £10/month. |
| Recoverability (NFR08) | [ ] A failed run can be re-run from Run Discovery Now (verified locally); a Supabase backup schedule is noted. |
| Operability (NFR11) | [ ] The 60-day inactivity pause on GitHub scheduled workflows is noted in the operating guide. |
| Handover (AC09, AC10) | [ ] Demola does one full journey: invite, run, review, publish, remove, settings, weekly draft. |
| Targets (AC04, AC08, ST01–ST06) | Record real figures only. Locally about 15 candidates per run come from key-free sources, so 30+ verified roles probably need Adzuna/Reed keys. See `10_SOURCE_FEASIBILITY.md`. |

## D. Go-live order

1. Create the production Supabase project. `db push`. Run the baseline query (section A).
2. Auth: disable sign-ups, set the Site URL and redirect URLs, configure custom SMTP, and apply the email templates (`SETUP.md` §2).
3. Make the first administrator (`SETUP.md` §3).
4. Deploy the Edge Functions (`trigger-discovery`, `invite-users`, `delete-user`) and set their secrets: `SITE_URL`, `GITHUB_TOKEN`, `GITHUB_REPO`.
   Add GitHub secrets `ADZUNA_APP_ID` / `ADZUNA_APP_KEY` (consider generating a fresh key: the current one was shared in chat).
5. Add the GitHub repository secrets. Push the code (only when the client approves).
6. Deploy the Lovable frontend with `VITE_SUPABASE_URL` and the publishable key only.
7. Demola checks terms and enables sources, then runs discovery, reviews and publishes.
8. Invite one pilot Fellow, then the cohort (at most 100 per invitation batch).
