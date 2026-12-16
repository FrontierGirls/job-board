# 05 · Architecture assessment

## 1. How the application works today, end to end

There are **two disconnected systems** in the folder.

**System 1: the Lovable app (what stakeholders have seen).**
1. *Origin of job records*: ten objects typed by hand into `src/lib/jobs.ts` (`SEED_JOBS`).
2. *Loading*: on every page load, `useState(SEED_JOBS)` copies them into browser memory (`routes/index.tsx:75`).
3. *Processing*: `filterJobs` / `sortJobs` run in the browser; KPI counts are derived from the array.
4. *Storage*: none. Memory only.
5. *Retrieval by the UI*: direct reference to the in-memory array. No network.
6. *Admin decisions*: `setStatus()` mutates React state. They are lost on refresh and invisible to anyone else.
7. *Fellows*: "Fellow View" filters the same array to `status === "Approved"`. Anyone can switch to "Admin View".

**System 2: backend + `web/` (built, offline-tested, never deployed).**
1. *Origin*: 11 connectors fetch public boards, search APIs and employer ATS boards (`ingestion/frontier_ingest/connectors/`).
2. *Loading*: a GitHub Actions job (weekly cron, manual, or dispatched by the `trigger-discovery` Edge Function) runs `python -m frontier_ingest`.
3. *Processing*: classify → filter (role family, region, seniority, freshness, deadline) → review flags → internal fit score → link check.
4. *Storage*: `ingest_upsert_jobs` writes `pending` rows to Supabase Postgres; it reconciles listings and expires proven closures; run history goes to `discovery_runs`.
5. *Retrieval*: `web/` reads with the anon key + user session. Admins read `jobs` through RLS; Fellows read only the `fellow_jobs` view.
6. *Admin decisions*: Server Actions call `SECURITY DEFINER` RPCs (`admin_approve_job` with checklist, etc.) and every change is logged in `job_events`. Rediscovery cannot undo decisions.
7. *Fellows*: `fellow_jobs` shows only published, unexpired rows with public columns, and only to active users.

**What is actually running today:** neither system is connected to a real database. System 1 runs locally on mock data, and README links a Lovable-hosted copy. System 2 has no Supabase project, no pushed repository, no secrets and no deployment.

## 2. Diagram 1: current architecture (as found in the codebase)

```mermaid
flowchart LR
  subgraph LOV["Lovable frontend (frontier-opportunity-compass-main) — RUNS, MOCK ONLY"]
    SEED["lib/jobs.ts<br/>SEED_JOBS (10 hard-coded)"] --> STATE["React useState<br/>(browser memory)"]
    STATE --> FV["'Fellow View'<br/>(client toggle)"]
    STATE --> AV["'Admin View'<br/>(client toggle, no auth)"]
    AV -- "Approve / Reject<br/>setStatus()" --> STATE
    AV --> WD["Weekly email/WhatsApp<br/>text generator"]
  end

  subgraph REPO["Backend code in repo — BUILT, OFFLINE-TESTED, NEVER DEPLOYED"]
    direction TB
    GHA[".github/workflows/discovery.yml<br/>(cron Mon 06:17, dispatch)"] -.-> ING["ingestion/frontier_ingest<br/>11 connectors · filters · scoring · links"]
    ING -.->|"service_role<br/>ingest_* RPCs"| DB[("supabase/migrations<br/>tables · RLS · fellow_jobs view<br/>admin_* RPCs")]
    EF["Edge Functions<br/>trigger-discovery · invite-users"] -.-> DB
    EF -.->|"workflow_dispatch"| GHA
    WEB["web/ Next.js 16<br/>Fellow board + admin portal"] -.->|"anon key + session"| DB
    WEB -.-> EF
  end

  SRC["Public job APIs<br/>(Remotive, Remote OK, Himalayas,<br/>WWR, Arbeitnow …)"] -.->|"verified live in audit<br/>(dry run, no DB)"| ING

  SUPA[("Supabase project<br/>NOT LINKED")]:::missing
  GH["GitHub repo bami25/gt-jobs-agent<br/>EMPTY · no secrets"]:::missing
  VER["Vercel<br/>NOT DEPLOYED"]:::missing
  DB -. "not applied" .- SUPA
  GHA -. "not pushed" .- GH
  WEB -. "not deployed" .- VER

  LOV x--x|"NO CONNECTION"| REPO

  classDef missing fill:#fde2e2,stroke:#b42318,color:#7a1010;
```

## 3. Diagram 2: proposed target architecture (from the requirements)

```mermaid
flowchart LR
  subgraph SOURCES["Permitted job sources"]
    PUB["Public boards<br/>Remotive · Remote OK · Himalayas · WWR · Arbeitnow"]
    KEY["Search APIs (keys)<br/>Adzuna · Reed"]
    ATS["Employer ATS boards<br/>Greenhouse · Lever · Ashby · SmartRecruiters"]
    MAN["Manual roles<br/>(LinkedIn/Indeed alerts, partners)"]
  end

  subgraph GH["GitHub (client-owned repo, default branch)"]
    CRON["discovery.yml<br/>weekly cron + workflow_dispatch"]
    CI["ci.yml<br/>pytest · PGlite · frontend builds"]
    PY["Python ingestion engine<br/>normalise · filter · dedupe · verify links · score"]
    CRON --> PY
  end

  subgraph SB["Supabase (client-owned project)"]
    AUTH["Supabase Auth<br/>invite-only · SMTP · reset"]
    PG[("Postgres + RLS<br/>jobs · sources · runs · events · profiles")]
    VIEW["fellow_jobs view<br/>published · unexpired · public columns"]
    RPC["admin_* RPCs (require_admin)<br/>+ NEW admin_weekly_digest"]
    INGRPC["ingest_* RPCs<br/>(service_role only)"]
    EDGE["Edge Functions<br/>trigger-discovery · invite-users"]
    PG --- VIEW
    PG --- RPC
    PG --- INGRPC
  end

  subgraph VERCEL["Vercel"]
    LOVFE["Lovable frontend (primary, branded)<br/>Fellow board · job detail · admin review<br/>weekly summary drafts"]
    WEBFE["web/ Next.js (fallback / full admin console)<br/>optional — removable"]
  end

  PUB --> PY
  KEY --> PY
  ATS --> PY
  PY -->|"secret key (GitHub secret)"| INGRPC
  EDGE -->|"workflow_dispatch (GITHUB_TOKEN)"| CRON
  MAN -->|"admin_create_job"| RPC

  FELLOW(("Fellow")) --> LOVFE
  ADMIN(("Admin<br/>Demola / Girls Talk")) --> LOVFE
  ADMIN -.-> WEBFE
  LOVFE -->|"anon key + user JWT"| AUTH
  LOVFE -->|"select fellow_jobs"| VIEW
  LOVFE -->|"rpc admin_*"| RPC
  LOVFE -->|"functions.invoke"| EDGE
  WEBFE -.->|"same contract"| SB
  ADMIN -->|"copies human-approved<br/>email / WhatsApp text"| OUT["Email / WhatsApp<br/>(sent manually)"]
```

## 4. Missing connections between current and target

| # | Missing connection | From → To | Blocking? | Plan task |
|---|---|---|---|---|
| C1 | Project-level Git repository with commits, pushed to a client-owned GitHub repo on the default branch | local folder → GitHub | **Yes** (Actions, Vercel and Edge dispatch all need it) | P1-01, P1-02 |
| C2 | Supabase project linked; migrations applied; Auth configured; first admin | `supabase/` → hosted project | **Yes** | P2-01 … P3-03 |
| C3 | GitHub Actions secrets (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, Adzuna, Reed) | GitHub → Supabase / APIs | Yes for discovery | P10-01 |
| C4 | Edge Functions deployed with `GITHUB_TOKEN`, `GITHUB_REPO`, `SITE_URL`, `ALLOWED_ORIGINS` | Supabase → GitHub | Yes for "Run discovery" button | P10-02 |
| C5 | **Lovable → Supabase**: supabase-js client, env vars, session handling | Lovable → Auth/PostgREST | **Yes** for the Lovable path | P7-01 … P7-03 |
| C6 | **Lovable job board → `fellow_jobs`** (replace `SEED_JOBS`) | Lovable → view | Yes | P9-01 |
| C7 | **Lovable admin actions → `admin_*` RPCs** with checklist | Lovable → RPCs | Yes | P8-01 … P8-03 |
| C8 | **Weekly digest RPC** feeding Lovable drafts | DB → Lovable | Should-have | P6-01, P8-06 |
| C9 | Frontend deployed on Vercel (Lovable needs a Nitro `vercel` preset; `web/` is Vercel-ready) | frontend → Vercel | Yes | P12-01 … P12-03 |
| C10 | Supabase Auth redirect URLs + SMTP pointing at the deployed frontend | Auth → frontend | Yes for invites/reset | P3-02 |

## 5. Key architectural decision: which frontend?

| Option | Description | Pros | Cons | Effort to MVP |
|---|---|---|---|---|
| **A. Lovable for everything** | Wire Lovable to the backend and rebuild all admin screens in it | One branded UI; matches the brief "preserve the Lovable frontend" | Lovable lacks ~70% of the admin features (edit, manual add, archive/restore, sources, runs, discovery, users, settings, checklist). Largest effort; highest risk for the 16 Dec date. | High |
| **B. Lovable for Fellows + core review; `web/` as admin console** *(recommended)* | Lovable gets auth, the Fellow board, job detail, review queue with checklist approve/reject, and weekly drafts. Rarer admin tasks (sources, runs, users, settings, edit) are delivered by `web/` at a separate URL against the same backend. | Keeps the Lovable design where Fellows and Demola spend their time; all requirements are covered on day one by existing, building code; proves FR21 portability | Two deployments; two logins (same Supabase account) | Medium |
| **C. `web/` only, re-skinned with Lovable's brand** | Deploy `web/` now; copy Lovable's palette, fonts and logo into `globals.css`/`brand.tsx`; Lovable stays a design reference | Fastest path to a working, secure MVP tomorrow | Does not preserve the Lovable codebase (conflicts with the brief) | Low |

The requirements say "Next.js/TypeScript/Tailwind frontend on Vercel" and "can be replaced by Ruby's frontend". The brief says "preserve the existing [Lovable] frontend". **This needs a decision from you and the frontend contributor.** If the 16 Dec date is firm, consider **C for the demo and B as the follow-up**.

## 6. Architectural rules that must continue to hold

- Frontend(s) hold no business rules: all rules live in SQL functions and the Python engine.
- Browser code uses only the anon/publishable key. The service-role key lives only in GitHub secrets and Supabase function env.
- Fellows read jobs only through `fellow_jobs`. Exposing a new column (e.g. a public "verified" flag for Lovable's badges) is a security change that needs a migration **and** a test.
- Nothing publishes or sends automatically.
