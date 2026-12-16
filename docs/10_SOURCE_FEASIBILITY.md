# Source feasibility matrix

Study date: **15 December 2026**. Scope: every source the client named, plus UK employers that publish jobs
through Greenhouse, Lever, Ashby or SmartRecruiters.

**Method:**
- Each source was checked against its live public endpoints, with one polite request per check.
- The checks used the project's own connectors and the agreed filters, **unchanged**: role families,
  geography, seniority, freshness and deadline.
- For sources without an API, I looked for an official feed and checked `robots.txt` and the terms.
- Nothing was scraped. No access restriction was bypassed: sites that refuse automated clients
  (HTTP 403, `Disallow: /`) were recorded as such and not retried.

**Key to "Tested":**

| Label | Meaning |
|---|---|
| **Tested (live)** | Fetched live through our connector on 15 Dec 2026; counts are measured. |
| **Tested (feasibility)** | Live checks of the site, platform, `robots.txt` and feed only. No jobs collected (none permitted). |
| **Untested** | Could not be run here: needs an API key or a partner agreement. |

None of this is deployed. All counts are **candidates before human review**. A role only counts towards
the "30 verified live roles" target after an admin approves it with the checklist.

## 1. Summary

| | Sources | Automated? | Tested |
|---|---|---|---|
| Public job-board APIs | Remotive, Remote OK, We Work Remotely, Himalayas, Arbeitnow | Yes, enabled locally | Tested (live) |
| Licensed search APIs | Adzuna, Reed | Yes, once API keys exist | Untested (no keys) |
| Employer boards | 42 UK-relevant employers on Greenhouse, Lever, Ashby and SmartRecruiters (section 3) | Yes, after an admin checks terms and switches each on | Tested (live) |
| Big job sites | LinkedIn Jobs, Indeed, Glassdoor | No: no permitted public jobs API | Feasibility (documented terms) |
| Named employers | Siemens, NatWest, Akamai, Deloitte UK, Virgin Media O2, Vodafone, BT, Meta, Snap, Amazon, PwC UK, SAP, Visa | No permitted feed today (Visa: empty SmartRecruiters board) | Tested (feasibility) |
| Niche boards | Welcome to the Jungle, Escape the City, Work in Startups | No: partner access only, or blocked | Tested (feasibility) |

## 2. Full matrix: the 30 named sources

| # | Source | How it could connect | Status | Tested | Keys or permissions needed |
|---|---|---|---|---|---|
| 1 | Adzuna | Official REST search API (connector built) | Ready; off | Untested | Free developer account: `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` (GitHub secrets). Must show "Jobs by Adzuna" and link back. |
| 2 | Reed | Official REST search API (connector built) | Ready; off | Untested | Free key from reed.co.uk/developers: `REED_API_KEY`. |
| 3 | Arbeitnow | Public JSON API | Enabled locally | Tested (live): 500 fetched, 5 matched | None; attribution. Mostly EU roles. |
| 4 | Himalayas | Public JSON API | Enabled locally | Tested (live): 186 fetched, 0 matched | None; attribution. |
| 5 | Remotive | Public JSON API | Enabled locally | Tested (live): 11 fetched, 0 matched | None; Remotive asks for a link back and light use. |
| 6 | Remote OK | Public JSON API | Enabled locally | Tested (live): 100 fetched, 0 matched | None; must link back to Remote OK. |
| 7 | We Work Remotely | Public RSS feed | Enabled locally | Tested (live): 99 fetched, 0 matched | None; attribution. |
| 8 | LinkedIn Jobs | None permitted. Job-posting APIs are for partners posting jobs, not reading them. | Catalogue | Feasibility (terms) | Not available. Use LinkedIn job alerts → Add Opportunity. |
| 9 | Indeed | No permitted public jobs API for reading listings. | Catalogue | Feasibility (terms) | Not available. Use job alerts → Add Opportunity. |
| 10 | Glassdoor | None permitted. | Catalogue | Feasibility (terms) | Not available. Use job alerts → Add Opportunity. |
| 11 | Greenhouse (platform) | Public Job Board API per employer | 17 boards added (off) | Tested (live) | None; check each employer's terms. |
| 12 | Lever (platform) | Public Postings API per employer | 3 boards added (off) | Tested (live) | As above. |
| 13 | Ashby (platform) | Public Job Posting API per employer | 17 boards added (off) | Tested (live) | As above. |
| 14 | SmartRecruiters (platform) | Public Posting API per employer | 5 boards added (off) | Tested (live) | As above. |
| 15 | Siemens | Careers site on Avature. Job sitemaps are published for search engines; no public jobs API. | Catalogue | Tested (feasibility) | Siemens' written permission or an official XML/RSS feed. Meanwhile: job alerts; Adzuna/Reed. |
| 16 | NatWest | No public API or feed found. Advertises on UK boards (e.g. DWP Find a Job). | Catalogue | Tested (feasibility) | Feed from NatWest resourcing. Meanwhile: job alerts; Adzuna/Reed. |
| 17 | Akamai | No public API or feed found; few UK roles. | Catalogue | Tested (feasibility) | Job alerts; Adzuna/Reed. |
| 18 | Deloitte UK | apply.deloitte.co.uk (Avature); **robots.txt disallows all crawling**. | Catalogue | Tested (feasibility) | Do not collect. Feed from Deloitte UK recruitment; job alerts. |
| 19 | Virgin Media O2 | jobs.virginmediao2.co.uk (Avature); no public API. | Catalogue | Tested (feasibility) | Feed from VMO2 resourcing (early-careers team most relevant); job alerts; Adzuna/Reed. |
| 20 | Vodafone | opportunities.vodafone.com (SAP SuccessFactors). Feeds live under `/services/`, which **robots.txt disallows**. | Catalogue | Tested (feasibility) | Vodafone's permission for the SuccessFactors feed; job alerts; Adzuna/Reed. |
| 21 | BT | jobs.bt.com (SAP SuccessFactors). `/services/` disallowed. | Catalogue | Tested (feasibility) | BT's permission for the feed; job alerts; Adzuna/Reed. |
| 22 | Meta | No public API; robots.txt disallows data endpoints; terms prohibit automated collection. | Catalogue | Tested (feasibility) | Job alerts only. Few UK roles in scope. |
| 23 | Snap | No public API or feed. | Catalogue | Tested (feasibility) | Job alerts. Few UK roles in scope. |
| 24 | Amazon | **robots.txt `Disallow: /`**; conditions of use prohibit data mining. | Catalogue | Tested (feasibility) | Do not collect. Job alerts; Adzuna/Reed where Amazon UK advertises. |
| 25 | PwC UK | jobs.pwc.co.uk (Phenom, Workday behind it); no public API. | Catalogue | Tested (feasibility) | Feed from PwC UK recruitment; job alerts. |
| 26 | SAP | jobs.sap.com (SuccessFactors); robots.txt disallows search URLs. | Catalogue | Tested (feasibility) | Job alerts; Adzuna/Reed. |
| 27 | Visa | SmartRecruiters board `Visa` exists (added as an employer board, off) but had **0 postings**; listings now appear on corporate.visa.com. | Board added (off) | Tested (live): 0 | None for the board; re-check periodically. |
| 28 | Welcome to the Jungle | No public jobs API. WTTJ's API is for employers/ATS partners syncing their own jobs. | Catalogue | Tested (feasibility) | Partner agreement (tech-partners@wttj.co). Third-party scrapers are not a permitted route. |
| 29 | Escape the City | No documented API or RSS feed (site search runs on Algolia, which is not a permitted route). | Catalogue | Tested (feasibility) | Partner feed from Escape the City; job alerts. |
| 30 | Work in Startups | Site returns **HTTP 403** to automated clients (bot protection). No API/feed found. | Catalogue | Tested (feasibility) | Not bypassed. Contact the site for a feed; monitor by hand. |

**Legitimate routes for the 13 named employers (ranked):**
1. **Adzuna and Reed (licensed APIs).** Large UK employers advertise many roles there. This is the quickest
   permitted way to reach their vacancies, but Adzuna's documented search does not offer a company filter
   that I could confirm. Roles are found by our role-family keywords, not by employer.
2. **An official feed from the employer.** Avature, SuccessFactors and Phenom can all publish XML/RSS job
   feeds. Ask each employer's resourcing or early-careers team for permission and a feed URL. A
   permitted feed can then be added as a connector.
3. **Job-alert emails** from each careers site to the admin mailbox, plus **Add Opportunity** in the
   admin portal. This works today.

## 3. Employer boards added to the catalogue (all off until terms are checked)

Selection: UK headquarters or a major UK hiring presence, roles in the agreed categories, and a
complete listing (boards capped at 500 roles by the API were excluded). These 42 were chosen from 98
existing boards found among 184 candidate names. Large US-centred boards (OpenAI, Anthropic,
Databricks, Cloudflare and others) returned 0 matches against our criteria and were left out.

| Employer | Platform | Board id | Open roles | Met criteria | Example matched role |
|---|---|---|---:|---:|---|
| n8n | Ashby | `n8n` | 78 | 3 | Low-touch Customer Success Manager (Remote - EMEA) |
| ElevenLabs | Ashby | `elevenlabs` | 90 | 1 | Engineering - Internal AI Transformation |
| Intercom | Greenhouse | `intercom` | 151 | 1 | Customer Success Manager, Scale |
| Stripe | Greenhouse | `stripe` | 500 | 1 | Customer Success Manager (French-speaking) |
| Trainline | Ashby | `trainline` | 37 | 1 | Data Analyst |
| Version 1 | SmartRecruiters | `Version1` | 164 | 1 | Azure DevOps Engineer - Microsoft Power Platform |
| Wise | SmartRecruiters | `WISE` | 337 | 1 | AI Implementation Manager [KYC & KYB] |
| Writer | Ashby | `writer` | 49 | 1 | AI deployment engineer (UK) |
| ASOS | SmartRecruiters | `ASOS` | 57 | 0 |  |
| Auto Trader UK (Manchester) | Greenhouse | `autotrader` | 8 | 0 |  |
| Causaly | Ashby | `causaly` | 12 | 0 |  |
| Cleo | Greenhouse | `cleo` | 11 | 0 |  |
| Cognism | Greenhouse | `cognism` | 8 | 0 |  |
| Deliveroo | Greenhouse | `deliveroo` | 187 | 0 |  |
| Dojo | Greenhouse | `dojo` | 3 | 0 |  |
| Equal Experts | Greenhouse | `equalexperts` | 18 | 0 |  |
| Experian | SmartRecruiters | `Experian` | 416 | 0 |  |
| Faculty | Ashby | `faculty` | 98 | 0 |  |
| Farfetch | Lever | `farfetch` | 45 | 0 |  |
| GoCardless | Greenhouse | `gocardless` | 27 | 0 |  |
| Kaluza | Ashby | `kaluza` | 54 | 0 |  |
| Lawhive | Ashby | `lawhive` | 15 | 0 |  |
| Marshmallow | Ashby | `marshmallow` | 9 | 0 |  |
| Matillion (Manchester) | Lever | `matillion` | 18 | 0 |  |
| Moneybox | Ashby | `moneybox` | 14 | 0 |  |
| Monzo | Greenhouse | `monzo` | 60 | 0 |  |
| Motorway | Ashby | `motorway` | 22 | 0 |  |
| Multiverse | Ashby | `multiverse` | 19 | 0 |  |
| OakNorth | Ashby | `oaknorth` | 33 | 0 |  |
| Ocado Group | Greenhouse | `ocadogroup` | 56 | 0 |  |
| Peak (Manchester) | Greenhouse | `peak` | 55 | 0 |  |
| PolyAI | Greenhouse | `polyai` | 11 | 0 |  |
| Quantexa | Ashby | `quantexa` | 64 | 0 |  |
| Speechmatics | Ashby | `speechmatics` | 8 | 0 |  |
| Synthesia | Ashby | `synthesia` | 17 | 0 |  |
| THG (Manchester) | Greenhouse | `thehutgroup` | 87 | 0 |  |
| Thoughtworks | Ashby | `thoughtworks` | 53 | 0 |  |
| Tide | Greenhouse | `tide` | 88 | 0 |  |
| Valtech | Greenhouse | `valtech` | 136 | 0 |  |
| Visa | SmartRecruiters | `Visa` | 0 | 0 |  |
| Workato | Greenhouse | `workato` | 51 | 0 |  |
| Zopa | Lever | `zopa` | 31 | 0 |  |

**Totals:** 42 boards, 3197 open roles, 10 met the agreed criteria, 0 failures.

The admin adds more boards in **Admin → Sources → Add Employer Board** by pasting any job advert link.

## 4. Yield against the targets (30+ verified live roles, 80% relevance)

Measured on 15 Dec 2026, before human review:

| Source group | Listings fetched | Met criteria |
|---|---:|---:|
| 5 public boards | 896 | 5 |
| 42 employer boards | 3,197 | 10 |
| **Key-free total** | **4,093** | **15** |
| Adzuna, Reed | n/a | not measured (no keys) |

**Why so few:**
- Across all 98 boards probed (10,221 listings), the drops were: 9,789 outside the agreed role families,
  190 too senior, 172 outside the UK, 35 too old, and 24 in UK regions outside London and the North West.
- This is the agreed eligibility working as designed. **I did not loosen it.**

**Fix made, which tightens the criteria:**
- Remote roles whose every location names a non-UK country (for example "New York, United States")
  were previously kept as "eligibility unclear". They are now excluded.
- Roles that list the UK among their permitted countries are still kept. For example, n8n's EMEA
  remote roles list the United Kingdom.

**Assessment:**
- Key-free sources give about 15 candidates per run.
- Roles stay live for weeks, so the board grows over successive daily runs. Even so, **30+ verified live
  roles is unlikely without Adzuna and Reed**, the UK-wide sources most likely to carry entry-to-mid
  AI-adoption roles.
- Relevance (80%) can only be measured by a human rating a sample of approved roles; nothing has been
  rated yet.

**Recommended next steps:**
1. Create the free Adzuna and Reed keys.
2. Have an admin check terms for the employer boards and switch them on.
3. Run daily for a week and record the actual verified count and the relevance rating.

## 5. What an admin needs to provide

| Item | Who | Where it goes |
|---|---|---|
| Adzuna app id + key, Reed key | Client (free sign-up) | GitHub → Settings → Secrets (never in chat or code) |
| Terms check per source | Admin | Admin → Sources → switch on (confirmation is recorded) |
| Partner feeds (employers, WTTJ, Escape the City, Work in Startups) | Client relationships | Request feed URL and written permission; then a connector can be added |
| GitHub token for Run Discovery Now | Technical contact | Supabase function secrets `GITHUB_TOKEN`, `GITHUB_REPO` |

## 6. Greenhouse expansion (16 December 2026)

**Brief:** expand the existing Greenhouse integration without rebuilding the connector. Use only the official public
Job Board API (`https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs?content=true`).

### 6.1 Method
- **691 candidate employer names** (UK scale-ups, consultancies, AI/data firms, North West employers, and US/EU firms
  with London offices), plus token guesses for the client's 13 named employers.
- **Validation:** each candidate was checked against `GET /v1/boards/{token}` on the official API, one request at a
  time with a pause.
- **Measurement:** every board that exists was run through the project's own Greenhouse connector and the agreed filters
  in a **read-only dry run** (no database).
- **UK counts** use the same geography classifier as discovery.
- **Fix found during the research:** the connector was reading Greenhouse "offices" as the places a role is open to.
  Offices often list every office linked to a role, so a Copenhagen job linked to a London office was classed as London.
  The connector now uses the job's stated location, with offices only as a fallback; there is a test for this. All
  figures below were measured **after** the fix.
- **Not changed:**
  - **Dates:** `first_published` is the posting date and `updated_at` is never used. Only 1 of 15,746 roles lacked
    `first_published`; it stays "posting date unknown".
  - **Everything else:** the filters, verification, deduplication and admin approval rules.

### 6.2 EU-hosted boards
- **What the EU boards are:** some employers host their board on Greenhouse's EU instance
  (`job-boards.eu.greenhouse.io/<token>`).
- **Which API serves them:** the **standard API** (`boards-api.greenhouse.io`) serves them, and their job links point back
  to the EU board. **`boards-api.eu.greenhouse.io` does not exist** (no DNS record), even though one community package
  mentions it.
- **What this means for us:** the existing connector supports EU boards with no code change. The admin's Add Employer
  Board form accepts EU links (test added).
- **Found here:** 21 of the 150 boards are EU-hosted, e.g. Baringa, Autotrader, Gymshark, Brandwatch, Man Group.

### 6.3 Terms
- **What Greenhouse says:** its Job Board API documentation states no authentication is needed to read jobs, and that
  requests may be rate-limited. It describes the API as a way for an employer to build its own careers pages.
- **What it doesn't say:** neither the documentation nor Greenhouse's published terms grant or forbid redistribution by
  third parties. The job content belongs to each employer.
- **So:** every board starts **disabled, terms `unverified`**. Notes on each say "Terms not verified". An administrator
  must confirm each employer's terms in Admin → Sources before enabling it, which records who confirmed and when.

### 6.4 Results (measured 16 Dec 2026)

| Measure | Result |
|---|---|
| Candidate names tested | 691 |
| Greenhouse boards validated on the official API | **150** (21 EU-hosted) |
| Boards with at least one role in London, North West England or remote-UK | **111** (5 more have UK roles only outside those areas: Tide, Brex, mthree, Riverlane, Bloomreach) |
| Open roles on those 150 boards | 15,746 |
| UK roles | 2,221: London 1,109 · North West 92 · remote UK 240 · rest of UK 780 |
| Roles meeting the agreed criteria (category, entry–mid level, location, 18 days, deadline) | **4** |
| Why the rest were skipped | not a matching role category 14,187 · outside UK 280 · too senior 238 · too old 31 · UK outside target regions 16 |
| Added to the catalogue | **98 new boards** (all off, unverified) + measurements refreshed on 16 existing boards |
| Not added | 34 boards with no target-UK roles · Speechmatics (already on Ashby) · Wise (already on SmartRecruiters, no target-UK roles) |

**The 4 roles that met the criteria:**
- Stripe: Customer Success Manager (French-speaking), London.
- Fin (Intercom): Customer Success Manager, Scale, London.
- Trustpilot: Data Analyst – Trust, London.
- Algolia: EMEA Customer Success Manager (Italy market), London.

**North West England:** only 10 boards had North West roles today: THG 56, Deliveroo 12, Autotrader 7, SumUp 7,
Valtech 3, Moniepoint 2, Toast 2, Capital on Tap 1, Flexport 1, Raisin 1. None met the criteria on the day.

**What this means:**
- Greenhouse boards are mostly engineering, sales and senior roles.
- They add breadth (and North West coverage once enabled), but only a handful of qualifying roles per run.
- They are a **supplement** to Adzuna (17 qualifying roles per run) and Reed, not a replacement.

### 6.5 Client-prioritised vs supplementary employers
- **Client-prioritised:** Siemens, NatWest, Akamai, Deloitte, Virgin Media O2, Vodafone, BT, Meta, Snap, Amazon, PwC, SAP
  and Visa.
  - None has a Greenhouse board on the official API: every token guess returned "not found".
  - Their platforms remain as recorded in section 2 (Avature, SuccessFactors, Phenom, own sites and so on).
- **Supplementary:** all 150 boards below. The table marks none as prioritised because none is.

### 6.6 Controlled discovery test (local, permitted sources only)
- **What ran:** a real discovery run against the 11 sources enabled locally (terms confirmed for local development only),
  including the one Greenhouse board enabled locally (Monzo). The 98 new boards stayed off.
- **Result:** 11 sources, **0 failures**, 2,014 fetched, 24 matched.
  - All 24 were already known, so they were **updated, not duplicated** (0 new, 0 duplicate rows).
  - **Nothing was published automatically.** Every published role was approved by a named administrator.
- **Production:** none of these local approvals carry over; see `11_PRODUCTION_READINESS.md`.

### 6.7 Board-by-board results

| Employer | Board token | Careers URL | Hosting | API | Open roles | UK roles (London / NW / UK remote / other UK) | Met criteria | In catalogue |
|---|---|---|---|---|---|---|---|---|
| Stripe | `stripe` | https://stripe.com | standard | OK | 735 | 42 (39 / 0 / 0 / 3) | 1 | already (15 Dec) |
| Fin | `intercom` | https://job-boards.greenhouse.io/intercom | standard | OK | 151 | 35 (30 / 0 / 0 / 5) | 1 | already (15 Dec) |
| Trustpilot  | `trustpilot` | https://corporate.trustpilot.com | standard | OK | 52 | 22 (18 / 0 / 0 / 4) | 1 | added, off |
| Algolia | `algolia` | https://job-boards.greenhouse.io/algolia | standard | OK | 23 | 11 (7 / 0 / 1 / 3) | 1 | added, off |
| Jane Street | `janestreet` | https://www.janestreet.com | standard | OK | 218 | 145 (63 / 0 / 0 / 82) | 0 | added, off |
| Datadog | `datadog` | https://careers.datadoghq.com | standard | OK | 403 | 131 (17 / 0 / 4 / 110) | 0 | added, off |
| Canonical | `canonical` | https://job-boards.greenhouse.io/canonical | standard | OK | 320 | 118 (19 / 0 / 99 / 0) | 0 | added, off |
| Deliveroo  | `deliveroo` | https://job-boards.greenhouse.io/deliveroo | standard | OK | 187 | 115 (93 / 12 / 0 / 10) | 0 | already (15 Dec) |
| SumUp | `sumup` | https://sumup.com | standard | OK | 334 | 84 (18 / 7 / 0 / 59) | 0 | added, off |
| Capco | `capco` | https://job-boards.greenhouse.io/capco | standard | OK | 688 | 75 (54 / 0 / 0 / 21) | 0 | added, off |
| Graphcore | `graphcore` | https://job-boards.greenhouse.io/graphcore | standard | OK | 128 | 73 (14 / 0 / 0 / 59) | 0 | added, off |
| THG | `thehutgroup` | https://www.thg.com | standard | OK | 87 | 69 (5 / 56 / 0 / 8) | 0 | already (15 Dec) |
| Justworks | `justworks` | https://job-boards.greenhouse.io/justworks | standard | OK | 92 | 68 (0 / 0 / 1 / 67) | 0 | added, off |
| Baringa | `baringa` | https://job-boards.eu.greenhouse.io/baringa | EU | OK | 96 | 51 (50 / 0 / 1 / 0) | 0 | added, off |
| Databricks | `databricks` | https://databricks.com | standard | OK | 791 | 51 (47 / 0 / 3 / 1) | 0 | added, off |
| Anthropic | `anthropic` | https://job-boards.greenhouse.io/anthropic | standard | OK | 722 | 48 (48 / 0 / 0 / 0) | 0 | added, off |
| Monzo | `monzo` | https://job-boards.greenhouse.io/monzo | standard | OK | 60 | 47 (46 / 0 / 0 / 1) | 0 | already (15 Dec) |
| GitLab | `gitlab` | https://job-boards.greenhouse.io/gitlab | standard | OK | 235 | 40 (0 / 0 / 40 / 0) | 0 | added, off |
| Helsing | `helsing` | https://helsing.ai | standard | OK | 159 | 35 (33 / 0 / 0 / 2) | 0 | added, off |
| Isomorphic Labs | `isomorphiclabs` | https://job-boards.greenhouse.io/isomorphiclabs | standard | OK | 38 | 30 (30 / 0 / 0 / 0) | 0 | added, off |
| Capital on Tap | `capitalontap` | https://job-boards.greenhouse.io/capitalontap | standard | OK | 35 | 28 (19 / 1 / 0 / 8) | 0 | added, off |
| DataCamp | `datacamp` | https://job-boards.greenhouse.io/datacamp | standard | OK | 49 | 26 (4 / 0 / 1 / 21) | 0 | added, off |
| Careers at Tide | `tide` | https://job-boards.greenhouse.io/tide | standard | OK | 88 | 26 (0 / 0 / 0 / 26) | 0 | already (15 Dec) |
| Elastic | `elastic` | https://jobs.elastic.co | standard | OK | 302 | 25 (1 / 0 / 0 / 24) | 0 | added, off |
| Okta | `okta` | https://www.okta.com | standard | OK | 341 | 25 (5 / 0 / 0 / 20) | 0 | added, off |
| Blockchain.com | `blockchain` | https://job-boards.greenhouse.io/blockchain | standard | OK | 48 | 24 (24 / 0 / 0 / 0) | 0 | added, off |
| Ocado Group | `ocadogroup` | https://careers.ocadogroup.com | standard | OK | 56 | 24 (2 / 0 / 0 / 22) | 0 | already (15 Dec) |
| Braze | `braze` | https://job-boards.greenhouse.io/braze | standard | OK | 403 | 23 (22 / 0 / 1 / 0) | 0 | added, off |
| Flo Health | `flohealth` | https://job-boards.greenhouse.io/flohealth | standard | OK | 39 | 23 (23 / 0 / 0 / 0) | 0 | added, off |
| Samsara | `samsara` | https://www.samsara.com | standard | OK | 304 | 22 (12 / 0 / 10 / 0) | 0 | added, off |
| Affirm | `affirm` | https://job-boards.greenhouse.io/affirm | standard | OK | 220 | 21 (1 / 0 / 15 / 5) | 0 | added, off |
| Ebury | `ebury` | https://job-boards.eu.greenhouse.io/ebury | EU | OK | 182 | 21 (19 / 0 / 0 / 2) | 0 | added, off |
| Man Group | `mangroup` | https://job-boards.eu.greenhouse.io/mangroup | EU | OK | 52 | 20 (20 / 0 / 0 / 0) | 0 | added, off |
| Scale AI | `scaleai` | https://job-boards.greenhouse.io/scaleai | standard | OK | 165 | 20 (14 / 0 / 6 / 0) | 0 | added, off |
| HelloFresh | `hellofresh` | https://careers.hellofresh.com | standard | OK | 347 | 18 (3 / 0 / 0 / 15) | 0 | added, off |
| Ripple  | `ripple` | https://ripple.com | standard | OK | 98 | 18 (18 / 0 / 0 / 0) | 0 | added, off |
| Carta | `carta` | https://job-boards.greenhouse.io/carta | standard | OK | 62 | 17 (17 / 0 / 0 / 0) | 0 | added, off |
| Celonis | `celonis` | https://job-boards.greenhouse.io/celonis | standard | OK | 247 | 17 (15 / 0 / 0 / 2) | 0 | added, off |
| Contentful | `contentful` | https://job-boards.greenhouse.io/contentful | standard | OK | 47 | 17 (10 / 0 / 0 / 7) | 0 | added, off |
| Figma | `figma` | https://job-boards.greenhouse.io/figma | standard | OK | 153 | 17 (17 / 0 / 0 / 0) | 0 | added, off |
| Red Badger | `redbadger` | https://content.red-badger.com | standard | OK | 23 | 14 (10 / 0 / 0 / 4) | 0 | added, off |
| Reddit | `reddit` | https://job-boards.greenhouse.io/reddit | standard | OK | 182 | 13 (8 / 0 / 5 / 0) | 0 | added, off |
| Toast | `toast` | https://careers.toasttab.com | standard | OK | 306 | 13 (5 / 2 / 0 / 6) | 0 | added, off |
| Appian Corporation  | `appian` | https://job-boards.greenhouse.io/appian | standard | OK | 152 | 12 (4 / 0 / 0 / 8) | 0 | added, off |
| Coinbase | `coinbase` | https://www.coinbase.com | standard | OK | 225 | 12 (4 / 0 / 8 / 0) | 0 | added, off |
| Grafana Labs | `grafanalabs` | https://job-boards.greenhouse.io/grafanalabs | standard | OK | 120 | 12 (0 / 0 / 12 / 0) | 0 | added, off |
| MongoDB | `mongodb` | https://www.mongodb.com | standard | OK | 450 | 12 (12 / 0 / 0 / 0) | 0 | added, off |
| Adyen | `adyen` | https://job-boards.greenhouse.io/adyen | standard | OK | 230 | 11 (11 / 0 / 0 / 0) | 0 | added, off |
| GoCardless | `gocardless` | https://job-boards.greenhouse.io/gocardless | standard | OK | 27 | 11 (5 / 0 / 0 / 6) | 0 | already (15 Dec) |
| PhysicsX | `physicsx` | https://job-boards.eu.greenhouse.io/physicsx | EU | OK | 43 | 11 (10 / 0 / 0 / 1) | 0 | added, off |
| Valtech | `valtech` | https://job-boards.eu.greenhouse.io/valtech | EU | OK | 136 | 11 (5 / 3 / 0 / 3) | 0 | already (15 Dec) |
| Coursera | `coursera` | https://job-boards.greenhouse.io/coursera | standard | OK | 32 | 10 (2 / 0 / 0 / 8) | 0 | added, off |
| IMC | `imc` | https://job-boards.eu.greenhouse.io/imc | EU | OK | 138 | 10 (10 / 0 / 0 / 0) | 0 | added, off |
| Vercel | `vercel` | https://job-boards.greenhouse.io/vercel | standard | OK | 76 | 10 (10 / 0 / 0 / 0) | 0 | added, off |
| Block | `block` | https://block.xyz | standard | OK | 176 | 9 (9 / 0 / 0 / 0) | 0 | added, off |
| Raisin | `raisin` | https://job-boards.eu.greenhouse.io/raisin | EU | OK | 33 | 9 (3 / 1 / 0 / 5) | 0 | added, off |
| Winton | `winton` | https://job-boards.eu.greenhouse.io/winton | EU | OK | 9 | 9 (9 / 0 / 0 / 0) | 0 | added, off |
| Autotrader | `autotrader` | https://job-boards.eu.greenhouse.io/autotrader | EU | OK | 8 | 7 (0 / 7 / 0 / 0) | 0 | already (15 Dec) |
| Artefact | `artefact` | https://job-boards.greenhouse.io/artefact | standard | OK | 81 | 6 (6 / 0 / 0 / 0) | 0 | added, off |
| Dataiku | `dataiku` | https://job-boards.greenhouse.io/dataiku | standard | OK | 33 | 6 (4 / 0 / 2 / 0) | 0 | added, off |
| Elixirr Consulting | `elixirr` | https://www.elixirr.com | standard | OK | 17 | 6 (6 / 0 / 0 / 0) | 0 | added, off |
| JFrog | `jfrog` | https://join.jfrog.com | standard | OK | 88 | 6 (6 / 0 / 0 / 0) | 0 | added, off |
| LaunchDarkly | `launchdarkly` | https://job-boards.greenhouse.io/launchdarkly | standard | OK | 31 | 6 (6 / 0 / 0 / 0) | 0 | added, off |
| Mind Foundry | `mindfoundry` | https://www.mindfoundry.ai | standard | OK | 6 | 6 (1 / 0 / 0 / 5) | 0 | added, off |
| Twilio | `twilio` | https://job-boards.greenhouse.io/twilio | standard | OK | 102 | 6 (0 / 0 / 6 / 0) | 0 | added, off |
| Disguise Technologies Ltd | `disguisetechnologiesltd` | https://job-boards.eu.greenhouse.io/disguisetechnologiesltd | EU | OK | 5 | 5 (5 / 0 / 0 / 0) | 0 | added, off |
| Freenow by Lyft | `freenow` | https://job-boards.greenhouse.io/freenow | standard | OK | 18 | 5 (5 / 0 / 0 / 0) | 0 | added, off |
| Moniepoint | `moniepoint` | https://job-boards.eu.greenhouse.io/moniepoint | EU | OK | 80 | 5 (3 / 2 / 0 / 0) | 0 | added, off |
| PolyAI | `polyai` | https://job-boards.eu.greenhouse.io/polyai | EU | OK | 11 | 5 (2 / 0 / 0 / 3) | 0 | already (15 Dec) |
| Robinhood | `robinhood` | https://job-boards.greenhouse.io/robinhood | standard | OK | 186 | 5 (5 / 0 / 0 / 0) | 0 | added, off |
| Similarweb | `similarweb` | https://job-boards.greenhouse.io/similarweb | standard | OK | 43 | 5 (4 / 0 / 0 / 1) | 0 | added, off |
| Tanium | `tanium` | https://job-boards.greenhouse.io/tanium | standard | OK | 68 | 5 (0 / 0 / 2 / 3) | 0 | added, off |
| Wiz, Inc. | `wizinc` | https://www.wiz.io | standard | OK | 80 | 5 (4 / 0 / 1 / 0) | 0 | added, off |
| Airtable | `airtable` | https://job-boards.greenhouse.io/airtable | standard | OK | 11 | 4 (4 / 0 / 0 / 0) | 0 | added, off |
| Bitwarden | `bitwarden` | https://bitwarden.com | standard | OK | 28 | 4 (0 / 0 / 3 / 1) | 0 | added, off |
| Brandwatch | `brandwatch` | https://job-boards.eu.greenhouse.io/brandwatch | EU | OK | 12 | 4 (3 / 0 / 1 / 0) | 0 | added, off |
| CircleCI | `circleci` | https://www.circleci.com | standard | OK | 18 | 4 (0 / 0 / 1 / 3) | 0 | added, off |
| Cision | `cision` | https://job-boards.eu.greenhouse.io/cision | EU | OK | 27 | 4 (3 / 0 / 1 / 0) | 0 | added, off |
| Fastly | `fastly` | https://www.fastly.com | standard | OK | 54 | 4 (3 / 0 / 1 / 0) | 0 | added, off |
| Mirakl | `mirakl` | https://job-boards.greenhouse.io/mirakl | standard | OK | 22 | 4 (4 / 0 / 0 / 0) | 0 | added, off |
| Typeform | `typeform` | https://job-boards.greenhouse.io/typeform | standard | OK | 6 | 4 (0 / 0 / 4 / 0) | 0 | added, off |
| Fivetran  | `fivetran` | https://www.fivetran.com | standard | OK | 168 | 3 (2 / 0 / 1 / 0) | 0 | added, off |
| Form3 - External | `form3` | https://www.form3.tech | standard | OK | 6 | 3 (0 / 0 / 3 / 0) | 0 | added, off |
| Gymshark | `gymshark` | https://job-boards.eu.greenhouse.io/gymshark | EU | OK | 3 | 3 (1 / 0 / 0 / 2) | 0 | added, off |
| Mixpanel | `mixpanel` | https://job-boards.greenhouse.io/mixpanel | standard | OK | 38 | 3 (3 / 0 / 0 / 0) | 0 | added, off |
| PagerDuty | `pagerduty` | https://job-boards.greenhouse.io/pagerduty | standard | OK | 52 | 3 (3 / 0 / 0 / 0) | 0 | added, off |
| Qualtrics | `qualtrics` | https://www.qualtrics.com | standard | OK | 224 | 3 (3 / 0 / 0 / 0) | 0 | added, off |
| Showpad | `showpad` | https://job-boards.greenhouse.io/showpad | standard | OK | 24 | 3 (3 / 0 / 0 / 0) | 0 | added, off |
| Smartsheet | `smartsheet` | https://job-boards.greenhouse.io/smartsheet | standard | OK | 81 | 3 (3 / 0 / 0 / 0) | 0 | added, off |
| Speechmatics | `speechmatics` | https://job-boards.eu.greenhouse.io/speechmatics | EU | OK | 8 | 3 (1 / 0 / 0 / 2) | 0 | not added: already via ashby-speechmatics |
| Veriff | `veriff` | https://www.veriff.com | standard | OK | 9 | 3 (0 / 0 / 3 / 0) | 0 | added, off |
| Collibra | `collibra` | https://www.collibra.com | standard | OK | 20 | 2 (1 / 0 / 0 / 1) | 0 | added, off |
| Dojo | `dojo` | https://www.dojo.careers | standard | OK | 3 | 2 (2 / 0 / 0 / 0) | 0 | already (15 Dec) |
| Flexport | `flexport` | https://job-boards.greenhouse.io/flexport | standard | OK | 226 | 2 (1 / 1 / 0 / 0) | 0 | added, off |
| Netcraft | `netcraft` | https://job-boards.eu.greenhouse.io/netcraft | EU | OK | 9 | 2 (2 / 0 / 0 / 0) | 0 | added, off |
| Pinterest | `pinterest` | https://www.pinterestcareers.com | standard | OK | 138 | 2 (2 / 0 / 0 / 0) | 0 | added, off |
| Recorded Future | `recordedfuture` | https://job-boards.greenhouse.io/recordedfuture | standard | OK | 56 | 2 (2 / 0 / 0 / 0) | 0 | added, off |
| YLD | `yld` | https://job-boards.eu.greenhouse.io/yld | EU | OK | 4 | 2 (1 / 0 / 1 / 0) | 0 | added, off |
| Asana | `asana` | https://www.asana.com | standard | OK | 120 | 1 (1 / 0 / 0 / 0) | 0 | added, off |
| Cockroach Labs | `cockroachlabs` | https://www.cockroachlabs.com | standard | OK | 7 | 1 (1 / 0 / 0 / 0) | 0 | added, off |
| Cognism | `cognism` | https://www.cognism.com | standard | OK | 8 | 1 (1 / 0 / 0 / 0) | 0 | already (15 Dec) |
| Copper.co | `copperco` | https://job-boards.eu.greenhouse.io/copperco | EU | OK | 2 | 1 (1 / 0 / 0 / 0) | 0 | added, off |
| Duolingo | `duolingo` | https://careers.duolingo.com | standard | OK | 60 | 1 (1 / 0 / 0 / 0) | 0 | added, off |
| Flow Traders | `flowtraders` | https://job-boards.greenhouse.io/flowtraders | standard | OK | 42 | 1 (1 / 0 / 0 / 0) | 0 | added, off |
| General Assembly | `generalassembly` | https://job-boards.greenhouse.io/generalassembly | standard | OK | 22 | 1 (0 / 0 / 1 / 0) | 0 | added, off |
| Honeycomb.io | `honeycomb` | https://job-boards.greenhouse.io/honeycomb | standard | OK | 17 | 1 (0 / 0 / 1 / 0) | 0 | added, off |
| New Relic | `newrelic` | https://job-boards.greenhouse.io/newrelic | standard | OK | 43 | 1 (1 / 0 / 0 / 0) | 0 | added, off |
| OVO Energy | `ovoenergy` | https://careers.ovo.com | standard | OK | 1 | 1 (0 / 0 / 1 / 0) | 0 | added, off |
| Roblox | `roblox` | https://careers.roblox.com | standard | OK | 258 | 1 (1 / 0 / 0 / 0) | 0 | added, off |
| Starburst | `starburst` | https://job-boards.greenhouse.io/starburst | standard | OK | 31 | 1 (1 / 0 / 0 / 0) | 0 | added, off |
| Sumo Logic | `sumologic` | https://job-boards.greenhouse.io/sumologic | standard | OK | 29 | 1 (1 / 0 / 0 / 0) | 0 | added, off |
| Typeface | `typeface` | https://job-boards.greenhouse.io/typeface | standard | OK | 16 | 1 (1 / 0 / 0 / 0) | 0 | added, off |
| Cleo (US)  | `cleo` | https://job-boards.greenhouse.io/cleo | standard | OK | 11 | 0 (0 / 0 / 0 / 0) | 0 | already (15 Dec) |
| Equal Experts | `equalexperts` | https://job-boards.greenhouse.io/equalexperts | standard | OK | 18 | 0 (0 / 0 / 0 / 0) | 0 | already (15 Dec) |
| Peak Physical Therapy - Upstream | `peak` | https://job-boards.greenhouse.io/peak | standard | OK | 55 | 0 (0 / 0 / 0 / 0) | 0 | already (15 Dec) |
| Brex | `brex` | https://www.brex.com | standard | OK | 281 | 82 (0 / 0 / 0 / 82) | 0 | not added: no target-UK roles |
| mthree | `mthree` | https://mthree.com | standard | OK | 51 | 29 (0 / 0 / 0 / 29) | 0 | not added: no target-UK roles |
| Riverlane | `riverlane` | https://www.riverlane.com | standard | OK | 32 | 18 (0 / 0 / 0 / 18) | 0 | not added: no target-UK roles |
| Bloomreach | `bloomreach` | https://job-boards.greenhouse.io/bloomreach | standard | OK | 55 | 2 (0 / 0 / 0 / 2) | 0 | not added: no target-UK roles |
| Bitpanda | `bitpanda` | https://job-boards.eu.greenhouse.io/bitpanda | EU | OK | 26 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Bugcrowd | `bugcrowd` | https://job-boards.greenhouse.io/bugcrowd | standard | OK | 13 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Cabify | `cabify` | https://job-boards.greenhouse.io/cabify | standard | OK | 28 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Calendly | `calendly` | https://job-boards.greenhouse.io/calendly | standard | OK | 3 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Chime Financial, Inc | `chime` | https://job-boards.greenhouse.io/chime | standard | OK | 76 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Cloudflare | `cloudflare` | https://job-boards.greenhouse.io/cloudflare | standard | OK | 554 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Discord | `discord` | https://job-boards.greenhouse.io/discord | standard | OK | 26 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Dropbox | `dropbox` | https://jobs.dropbox.com | standard | OK | 81 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| FourKites | `fourkites` | https://job-boards.greenhouse.io/fourkites | standard | OK | 11 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Gemini | `gemini` | https://job-boards.greenhouse.io/gemini | standard | OK | 5 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Gusto, Inc. | `gusto` | https://job-boards.greenhouse.io/gusto | standard | OK | 87 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Instacart | `instacart` | https://instacart.careers | standard | OK | 107 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Labelbox | `labelbox` | https://job-boards.greenhouse.io/labelbox | standard | OK | 15 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Lovable | `lovable` | https://job-boards.greenhouse.io/lovable | standard | OK | 60 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| LV's Number 1 Company | `lv` | https://job-boards.greenhouse.io/lv | standard | OK | 1 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Lyft | `lyft` | https://app.careerpuck.com | standard | OK | 147 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Marshall Wace | `marshallwace` | https://job-boards.greenhouse.io/marshallwace | standard | OK | 0 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| N26 | `n26` | https://n26.com | standard | OK | 26 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Netlify | `netlify` | https://job-boards.greenhouse.io/netlify | standard | OK | 4 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Optiver | `optiver` | https://job-boards.greenhouse.io/optiver | standard | OK | 0 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| project44 | `project44` | https://job-boards.greenhouse.io/project44 | standard | OK | 10 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| General Assembly Remote Jobs  | `remote` | https://job-boards.greenhouse.io/remote | standard | OK | 2 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Satalia | `satalia` | https://job-boards.greenhouse.io/satalia | standard | OK | 0 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Spectrum | `spectrum` | https://job-boards.greenhouse.io/spectrum | standard | OK | 0 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Squarespace | `squarespace` | https://www.squarespace.com | standard | OK | 24 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Stability AI | `stabilityai` | https://job-boards.eu.greenhouse.io/stabilityai | EU | OK | 5 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Textio | `textio` | https://www.textio.com | standard | OK | 1 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Trade Republic Customer Council | `traderepublic` | https://job-boards.greenhouse.io/traderepublic | standard | OK | 0 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Truecaller | `truecaller` | https://job-boards.greenhouse.io/truecaller | standard | OK | 38 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Unilever | `unilever` | https://job-boards.greenhouse.io/unilever | standard | OK | 0 | 0 (0 / 0 / 0 / 0) | 0 | not added: no target-UK roles |
| Wise Worksite Field Sales  | `wise` | https://job-boards.greenhouse.io/wise | standard | OK | 18 | 0 (0 / 0 / 0 / 0) | 0 | not added: already via smartrecruiters-wise |
