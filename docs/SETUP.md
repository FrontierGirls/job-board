# Technical setup, deployment and recovery

**Current production (V1):** site https://frontier-job-board.vercel.app · Supabase project `frontier-job-board`
(ref `xqubuardmfghpjyfnkqd`) · Vercel team "Frontier Fellow Job Board", project `frontier-job-board`, deploys from
`main` of FrontierGirls/job-board. Production auth settings live in `[remotes.production]` in `supabase/config.toml`
(apply with `npx supabase config push`).

Everything runs on accounts the client controls: **GitHub**, **Supabase**, **Vercel**, plus an email (SMTP) provider.
Allow about 60–90 minutes the first time. Steps are in order.

## 0. Prerequisites

- Node.js 20+ and Python 3.11+ locally (for the CLI steps and tests).
- A Supabase project (free tier is fine to start). Note its **project ref**, **URL**, **anon/publishable key** and
  **service_role/secret key** (Project Settings → API).
- The GitHub repository with this code pushed to `main`.

## 1. Database

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push          # applies supabase/migrations in order
```

This creates the tables, security rules, API functions, the 13 role families, the settings and the source catalogue
(all sources **disabled**).

Check: in Supabase → Table Editor you should see `jobs`, `sources` (31 rows), `role_families` (13 rows).

## 2. Authentication

In Supabase → Authentication:

1. **Sign In / Providers → Email**: keep Email enabled. **Turn off "Allow new users to sign up"** (invite-only).
2. **URL Configuration**:
   - Site URL: your production URL, e.g. `https://frontier-jobs.vercel.app`
   - Redirect URLs: add `https://<your-domain>/auth/callback`, `https://<your-domain>/auth/confirm`,
     and `http://localhost:3000/**` for local development.
3. **SMTP Settings**: configure a custom SMTP provider (e.g. Resend, Brevo, Postmark, or Google Workspace SMTP).
   Supabase's built-in email sender only sends a handful of emails per hour and is for testing only, so inviting a
   cohort of ~200 Fellows needs custom SMTP. Check the provider's free tier covers your volume (budget < £10/month).
4. **Email Templates** (recommended; they make links work in any browser). Replace the button links with:
   - *Invite user*: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/set-password`
   - *Reset password*: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/set-password`

   If you keep the default templates, invitations still work through `/auth/callback`.

## 3. First administrator

Invite yourself: Supabase → Authentication → Users → **Invite user** (your email). Accept the email and set a password
(after the web app is deployed; see step 6). Then make that account an admin in the SQL Editor:

```sql
update public.profiles set role = 'admin' where email = 'demola@example.org';
```

All later admins and Fellows are invited from the admin portal (People page).

## 4. Edge Functions

```bash
npx supabase functions deploy trigger-discovery
npx supabase functions deploy invite-users
npx supabase functions deploy delete-user
npx supabase functions deploy create-access-link

npx supabase secrets set \
  GITHUB_TOKEN=<fine-grained token> \
  GITHUB_REPO=<owner>/<repo> \
  GITHUB_REF=main \
  SITE_URL=https://<your-domain>
# optional: ALLOWED_ORIGINS=https://<your-domain>   (default allows any origin; calls still need a signed-in admin)
```

`GITHUB_TOKEN`: GitHub → Settings → Developer settings → Fine-grained tokens → only this repository →
Repository permissions **Actions: Read and write** (nothing else). Set an expiry and a calendar reminder to rotate it.

Both functions have `verify_jwt = false` in `supabase/config.toml` because they authorise the caller inside the
database (`is_admin()`), which works with both legacy and new Supabase JWT signing keys.

## 5. GitHub Actions

Repository → Settings → Secrets and variables → Actions → **New repository secret**:

| Secret | Value | Needed for |
|---|---|---|
| `SUPABASE_URL` | `https://<ref>.supabase.co` | always |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key or new `sb_secret_...` key | always |
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | from developer.adzuna.com | Adzuna source |
| `REED_API_KEY` | from reed.co.uk/developers | Reed source |

Workflows:
- **Job discovery** (`discovery.yml`): runs daily at 06:17 UTC, from the admin portal, or from the Actions tab
  (Run workflow). Scheduled workflows only run from the default branch, and GitHub disables schedules in repositories
  with no activity for 60 days. Re-enable from the Actions tab if that happens.
- **CI** (`ci.yml`): database tests, ingestion tests, web lint/typecheck/build, and the Lovable app (format, lint,
  types, tests, Vercel build) on every push and PR.

## 6. Web app on Vercel (V1: the Lovable app)

V1 ships the **Lovable app** (`frontier-opportunity-compass-main/`, TanStack Start). `web/` stays in the repository as
the fallback frontend and is not deployed.

1. Vercel → Add New Project → import the repository. **Root Directory: `frontier-opportunity-compass-main`**.
   Framework preset: Other. `vercel.json` there sets `npm ci` + `npm run build`. Nitro detects Vercel and writes
   Vercel's Build Output (`.vercel/output`): a server function for pages and static assets.
   CLI alternative: `cd frontier-opportunity-compass-main && vercel link && vercel deploy --prod`.
2. Environment variables (Production and Preview). They are read at **build** time, so redeploy after changing them:
   - `VITE_SUPABASE_URL` = `https://<ref>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = anon key or new `sb_publishable_...` key
   - **Never** add the service_role/secret key to Vercel.
3. Deploy, then put the production URL into Supabase Site URL / Redirect URLs (step 2) and `SITE_URL` (step 4).
   Redirect URLs for this app: `https://<your-domain>/auth/callback`, `https://<your-domain>/auth/confirm`,
   `https://<your-domain>/set-password`.

Every page is served with security headers (no framing, nosniff, strict referrer, HSTS, `noindex`), and
`robots.txt` disallows crawling: the board is private.

Hosting eligibility: Vercel's Hobby plan is for personal, non-commercial use. Confirm with the client whether an
organisational project qualifies; otherwise budget for Vercel Pro or another host. The frontend is independent of the
backend, so moving it changes nothing else.

## 7. Turn on sources and run discovery

1. Sign in as admin → **Sources**. For each source you want: read its terms (automated access, redistribution,
   attribution, rate limits), note what you checked in Settings → Notes, tick the confirmation and **Enable**.
   Adzuna/Reed also need their GitHub secrets.
2. Add employer boards (Greenhouse/Lever/Ashby/SmartRecruiters) with **Add an employer job board**.
3. **Overview → Run discovery now.** Watch **Discovery runs**; a GitHub log link appears once it starts.

## 8. Local development

```bash
cd web && cp .env.example .env.local   # point at the Supabase project (or a separate dev project)
npm install && npm run dev
```

Using a separate Supabase project for development is recommended; `supabase db push` works the same way.

## Monthly cost (target < £10)

| Item | Expected |
|---|---|
| Supabase Free (500 MB DB, Auth, Edge Functions) | £0. Free projects pause after about a week with no activity; the weekly run and Fellow visits normally prevent this. Upgrade (Pro ~$25/month) only if needed. |
| GitHub Actions | £0. A weekly run takes a few minutes, well inside the free allowance. |
| Vercel | £0 on Hobby if eligible; otherwise a paid plan or another host (see above). |
| SMTP provider | £0 on most free tiers at this volume. |
| Adzuna / Reed APIs | £0 (free developer keys; respect their rate limits). |
| AI/LLM | None. No paid AI dependency in the MVP. |

## Recovery

| Problem | What to do |
|---|---|
| A run shows **Failed** or **Partial failure** | Open the run (Discovery runs → Per source) or its GitHub log. Fix the cause (expired API key, source down), then run again. Re-running is always safe: no duplicates, no lost decisions. |
| A run stays **Queued/Running** | Runs with no progress for 60 minutes are marked failed automatically when the next run is requested. Check the Actions tab; if the token in `GITHUB_TOKEN` expired, create a new one and `supabase secrets set GITHUB_TOKEN=...`. |
| "GitHub is not configured" when running discovery | Set `GITHUB_TOKEN` and `GITHUB_REPO` (step 4), or start the workflow from the Actions tab meanwhile. |
| Invitations not arriving | Check SMTP settings and the provider's logs; Supabase → Authentication → Logs. |
| Someone is locked out | People page → Restore access; or they use "Forgotten your password?". |
| A source changed its API | Disable it on the Sources page so the rest keep running, then fix its connector (see docs/DEVELOPER_GUIDE.md). |
| Lost the last admin | SQL Editor: `update public.profiles set role = 'admin', status = 'active' where email = '...';` |
| Bad data in a job | Edit it on the job page; edited fields are locked against future runs. |
| Database restore | Supabase → Database → Backups (daily backups on paid plans). On Free, export important tables periodically (Table Editor → Export CSV). |
