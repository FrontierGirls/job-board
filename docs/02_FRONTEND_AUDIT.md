# 02 · Frontend audit

Two frontends exist. Section A covers the **Lovable export** (the frontend the brief asks to preserve and integrate). Section B covers the **Next.js `web/` app** that already talks to the backend. Section C compares them.

---

## A. Lovable frontend: `frontier-opportunity-compass-main/`

### A1. Technical profile

| Aspect | Finding | Evidence |
|---|---|---|
| Framework | **TanStack Start 1.168.61** (full-stack React framework with SSR) + TanStack Router 1.170.42 (file-based routing) | `package.json:51-53` |
| UI library | React 19.2, shadcn/ui (Radix primitives, "new-york" style), lucide icons, sonner toasts | `package.json`, `components.json` |
| Language | TypeScript 5.8, strict (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`) | `tsconfig.json` |
| Styling | Tailwind CSS 4.3 (CSS-first config in `src/styles.css`), `tw-animate-css`, oklch tokens for the **official brand palette** | `src/styles.css:75-116` |
| Build tool | Vite 8.1.7 via `@lovable.dev/vite-tanstack-config` 2.30.1; Nitro `3.0.260603-beta` for the server bundle | `vite.config.ts`, `package.json:91,95` |
| Package manager | **Bun** (`bun.lock`, `bunfig.toml` with a 24-hour release-age guard). README says `npm i`. Bun is not installed locally; the audit used `npm install --no-package-lock`. | `bunfig.toml` |
| Routing | File-based; **one route only: `/`** (`src/routes/index.tsx`). Root shell in `__root.tsx`. | `src/routeTree.gen.ts:14-18` |
| Pages / layouts | One page that switches between a "Fellow View" and an "Admin View" with React state. One root layout. 404 and error components. | `routes/index.tsx:74-303` |
| State management | Local `useState` only: `jobs` (initialised from `SEED_JOBS`), `filters`, `openId`, `tab`, `view`, `priorityFirst`. React Query is installed and provided but **never used**. | `routes/index.tsx:75-80` |
| Types / data model | `Job`, `Status`, `Location`, `OppType`, `DeadlineStatus`, `Filters` in `lib/jobs.ts:1-26` | see `08_INTEGRATION_CONTRACT.md` for the mapping to DB columns |
| Authentication | **None.** No login, logout, session, user object or route guard. | grep: no `supabase`, `auth`, `fetch(`, `localStorage` in `src/` |
| API integrations | **None.** No `fetch`, no server functions, no loaders. | as above |
| Supabase | **None.** `@supabase/supabase-js` is not a dependency. `start.ts:27-32` only has a comment explaining how auth middleware *could* be added. | `package.json`, `src/start.ts` |
| Environment variables | **None used.** The Lovable config would inject `VITE_*` variables if they existed. | |
| Tests | Vitest: `jobs.test.ts` (7 tests on seed data and helpers), `app-routing.test.tsx` (1 test). **8/8 pass.** | `09_TEST_REPORT.md` |
| Build / deploy | `vite build` → `.output/` for a **Cloudflare Worker** (`wrangler.json` generated). README links a live Lovable-hosted app. **No Vercel configuration.** | build log in `09_TEST_REPORT.md` |
| Brand assets | Palette and fonts are official (from the Lovable prompt). **The logo is a pointer to Lovable's CDN; the image file is not in the repo and returns 404 when served locally.** | `src/assets/frontier_logo.png.asset.json`; HTTP check |

### A2. Feature-by-feature: real or demonstration?

Method: code reading of every handler, plus running the dev server and fetching the rendered page. The browser extension was unavailable, so no click-through was recorded (see `09_TEST_REPORT.md`).

| Feature | What the UI shows | What actually happens | Verdict |
|---|---|---|---|
| **Fellow view** | "Opportunities for Fellows", 3 KPI cards, the 3 seed jobs with status "Approved" | `viewJobs = view === "fellow" ? approved : jobs` (`index.tsx:83-84`), filtering the **in-memory seed array** | **Visual demonstration** |
| **Admin view** | "Opportunity Review", 4 KPIs, all 10 seed jobs with status pills | Same array, unfiltered | **Visual demonstration** |
| **Fellow/Admin switch** | Toggle in the header | `setView()` in client state (`index.tsx:91-96`). **Anyone can open the admin view; there is no authentication or authorisation.** | **Not access control** |
| **Job cards** | Title, company, location, family, **"92% Match" fit score**, salary, job type, eligibility summary, posted date, deadline badge, Apply | Rendered from `SEED_JOBS`. **The internal fit score is shown in the Fellow view too** (`index.tsx:206`, `:264`), contrary to FR10 and NFR Security. | Demonstration, and **non-compliant** |
| **Search** | Keyword box (title, company, summary) | `filterJobs()` over the in-memory array (`jobs.ts:113-122`). Works instantly but only on seed data. | Functional logic on mock data |
| **Filters** | Family, Location (London / North West England / UK Remote), Type, Deadline (Expiring Soon, 7+ Days, Missing, Expired), Status (admin only), "Priority first", Reset | Pure client filtering. **No workplace-type filter** (FR13 requires it). Family options are derived from the seed data (`jobs.ts:99`). | Functional logic on mock data; partly matches FR13 |
| **Opportunity details** | Slide-over `Sheet`: summary, full description, eligibility notes, salary, type, posted/deadline dates, verification badges (Legitimate Employer / Working Link / Live Role) | Data from the seed array. Verification badges come from a hard-coded `verified` object. **These are internal verification results; showing them to Fellows is not in the requirements** and would need a security decision (the DB never exposes `verification`). | Demonstration |
| **"AI summary"** | Two-sentence summary on each card | Hard-coded strings in `SEED_JOBS`. There is no AI or any summary generation (FR09 is deferred; no LLM allowed for MVP). | **Mock** |
| **Application links** | "Apply" buttons, `target="_blank" rel="noreferrer"` | Hard-coded URLs; **several point to unrelated employers** (Siemens → kainos.com, NatWest → ocadogroup.com, Akamai → capgemini.com, Deloitte → coop.co.uk, Amazon → faculty.ai). | **Mock with misleading data** |
| **Approve / Reject** | Buttons on cards and in the drawer; toasts; KPI counts update | `setStatus()` updates React state (`index.tsx:87-90`). **No checklist, no note, no persistence, no audit trail. Every page load starts from the same seed state** (confirmed: a fresh `GET /` returns the seed data). | **Visual demonstration; does not persist** |
| **Editing** | Not present | | **Missing** |
| **Manual job creation** | Not present | | **Missing** |
| **Archive / unpublish / restore** | Not present (only Approved/Rejected) | | **Missing** |
| **Job discovery controls** | Not present | | **Missing** |
| **Discovery run history / errors** | Not present | | **Missing** |
| **Source management** | Not present | | **Missing** |
| **Weekly email & WhatsApp drafts** | "Generate Weekly Update Drafts" tab with two copy-ready texts | `emailDraft()` / `whatsappDraft()` build text from **all currently "Approved" in-memory jobs**: not "newly approved this week", no 8–10 cap or ranking. Copy uses `navigator.clipboard`. Nothing is sent (compliant with human-approval rules). | **Functional text generator on mock data**; useful logic to reuse |
| **Priority partners** | "Priority Partner" badges, KPI, priority-first sort (Siemens, NatWest, Akamai, Deloitte, Amazon) | Hard-coded list in `jobs.ts:32`. **Not in the requirements workbook and not in the database.** | Demonstration; **needs stakeholder confirmation** |
| **Account management / logout** | Not present | | **Missing** |
| **Loading / empty / error states** | Empty state for no matches and no approved roles; root error boundary and 404 | No loading states (nothing loads). | Partial |
| **Responsive design** | Tailwind responsive grid, mobile-friendly sheet | Visual only; not checked on devices in this audit | Present (visual) |
| **Accessibility** | `aria-label` on selects and the view switch, `aria-pressed` on toggles, semantic `article`/`dl` | Cards are clickable `<article onClick>` elements **without keyboard access** (no `role="button"`/`tabIndex`); the details drawer can't be opened by keyboard. | Partial |

### A3. Answers to the specific questions

- **Where do job records come from?** Hard-coded in `src/lib/jobs.ts` (`SEED_JOBS`, 10 records), copied into React state on page load. They are not generated, fetched or stored anywhere else.
- **Do admin actions persist after refresh?** **No.** State lives in a `useState` hook. A reload, a second tab or another user all see the original seed data.
- **Is access control real?** **No.** "Fellow View" and "Admin View" are a client-side toggle visible to everyone. There is no authentication, no role check and no server enforcement.
- **Is there a working backend behind any button?** **No.** No network requests are made apart from static assets and Google Fonts.

### A4. Frontend quality issues found

| Severity | Issue | Location |
|---|---|---|
| High | Internal fit score shown to Fellows | `routes/index.tsx:206, 264` |
| High | No authentication or authorisation; admin view public | `routes/index.tsx:121-130` |
| Medium | Fabricated listings attributed to real employers with mismatched links. If the Lovable app is public (README lists a live URL), this conflicts with "No fabricated jobs" (NFR Accuracy). | `lib/jobs.ts:36-97` |
| Medium | Logo depends on Lovable's CDN; 404 elsewhere | `assets/frontier_logo.png.asset.json` |
| Medium | Build targets Cloudflare Workers, not Vercel | `vite.config.ts` |
| Low | `robots.txt` allows indexing; an authenticated board should be `noindex` | `public/robots.txt` |
| Low | 182 Prettier errors fail `eslint .` (formatting only) | `index.tsx`, `jobs.ts`, `jobs.test.ts`, `__root.tsx` |
| Low | Job cards not keyboard-operable | `routes/index.tsx:199` |
| Low | Google Fonts loaded from Google's CDN (visitor IPs sent to Google; consider self-hosting for UK GDPR) | `routes/__root.tsx:99-100` |

---

## B. Next.js fallback frontend: `web/`

| Aspect | Finding |
|---|---|
| Framework | Next.js **16.5.1** App Router, React 19.3.1, TypeScript strict, Tailwind 4.3.3, npm (`package-lock.json`) |
| Routing | 19 routes: `/login`, `/forgot-password`, `/set-password`, `/auth/{callback,confirm,signout}`, `/jobs`, `/jobs/[id]`, `/admin`, `/admin/{review,jobs,jobs/[id],jobs/new,runs,sources,users,settings}` |
| Auth | Supabase Auth via `@supabase/ssr`; `proxy.ts` refreshes the session and redirects signed-out users; `requireUser()` / `requireAdmin()` in every page and server action; DB re-checks `is_admin()` |
| Data | Fellow pages read only `fellow_jobs` + `get_job_filter_options`; admin pages read tables (admin RLS) and write only via RPCs; Edge Functions for discovery and invites |
| Env vars | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `…PUBLISHABLE_KEY`). No secrets. |
| Tests | None of its own; CI runs lint + typecheck + build. **All three pass.** |
| Mock data | **None.** |
| Brand | **Temporary** purple tokens and an "F" wordmark (`globals.css`, `components/brand.tsx`) |
| Weekly summaries | **Not implemented** (the docs call FR07/FR20 out of scope) |
| Verified end to end? | **No.** No Supabase project was available, so the pages have not run against real data in this audit. The developer guide says they were checked against a mock API when generated. |

---

## C. Side-by-side capability comparison

| Capability | Lovable | `web/` |
|---|---|---|
| Real authentication (login/logout/reset/invite) | ✗ | ✓ (untested E2E) |
| Role-based access (admin vs Fellow) | ✗ toggle only | ✓ server + DB |
| Jobs from database | ✗ seed array | ✓ |
| Search / filter / detail / apply | mock ✓ (no workplace filter) | ✓ |
| Hides internal scores from Fellows | ✗ | ✓ |
| Approve with checklist, persisted | ✗ (no checklist, not persisted) | ✓ |
| Reject / archive / restore / edit / manual add | reject only (mock) | ✓ |
| Sources, runs, discovery trigger, users, settings | ✗ | ✓ |
| Weekly email/WhatsApp summary | mock ✓ | ✗ |
| Official brand palette and fonts | ✓ | ✗ (temporary) |
| Priority partner badges | mock ✓ | ✗ (not in requirements) |
| Hosting target | Cloudflare Worker (Lovable) | Vercel |

**Conclusion.** The Lovable export is a well-designed, on-brand **prototype**. It has no backend, no authentication, and no persistence. It also covers about a third of the admin requirements, and it breaks the "no scores for Fellows" rule. It can be integrated without changing its look. Integration does mean real engineering work: adding Supabase, auth routes, and route splitting, replacing the seed data, and adding the missing admin screens, or delegating them to `web/`. See `07_IMPLEMENTATION_PLAN.md` and `08_INTEGRATION_CONTRACT.md`.
