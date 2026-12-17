# Frontier Jobs: one-page operating guide

**Who:** Demola and designated Girls Talk administrators. **Where:** the Frontier Jobs site → **Admin**.
**Rule:** nothing reaches Fellows until an administrator approves it.

## Where to do things (Lovable admin, 15 Dec 2026)

Everything routine is in **Admin View** of the Fellow board app (`frontier-opportunity-compass-main/`).
You never need Supabase, GitHub or the code for these:

| Task | Where |
|---|---|
| Review, approve, reject roles | Review Opportunities tab: Approve (publishes immediately, no questions) or Reject |
| Edit a role | Edit on its card. Edited fields are never overwritten by discovery. |
| Add a role found by hand | Add Opportunity (top right). It goes to Review as pending. |
| Take a role off the board / bring it back | Remove from Board / Restore |
| Run discovery now | Run Discovery Now (top right). It also runs daily at 06:17 UTC. |
| See run history and failures | Discovery Runs tab: per source, what was fetched, matched, new and why others were skipped |
| Switch sources on/off, change settings | Sources tab: switch (asks you to confirm you checked the terms), Settings |
| Add an employer job board | Sources → Add Employer Board: paste any job advert link from Greenhouse, Lever, Ashby or SmartRecruiters |
| Priority employers (Meta, Deloitte, NatWest Group, PwC UK, SAP, Siemens and the others the client named) | **Priority Employers** tab: what each is searched with, last result, roles found, coverage (direct feed, aggregator, manual monitoring, permission needed). Add, edit, switch on/off, or remove (bin icon) when an employer is no longer a priority: its roles stay, without the badge. In Review, **Priority Only** shows just their roles; each has a **Priority Employer** badge. |
| Adzuna API limits | Settings → Freshness and checks: calls per run (60), per day (250), week (1,000), month (2,500). Discovery stops before going over any of them. |
| Fellow features | Fellows can **save** roles (bookmark on each card; Saved tab), track applications through **Applied, Interviewing, Offer, Unsuccessful** (My applications), rate a role **Good fit / Not relevant**, **report a problem** with a role (broken link, closed advert, wrong details), set **job preferences** (categories, locations, work arrangements) on the **Account** page, and change their display name or password. Their individual saves, applications, preferences and feedback are private; admins see only totals in Insights. |
| Possible duplicates | Review: roles that may repeat one already found carry **Possible duplicate** and a **Compare** button. **Approve** on such a role opens the comparison first: both roles side by side with why they matched (same employer or alias, same link, same job ID or reference, similar title or description, location). Choose **Approve anyway**, **Reject as duplicate** or **Not a duplicate** (it will not be flagged against that role again). The exact same advert found on another board (same application link, same employer job ID, or same employer and reference number) never reaches the queue: it is linked to the existing role and shown on it as **Also listed on…**. Discovery Runs shows how many were linked. |
| Details read from the advert | Roles show required experience, mandatory qualifications, languages, permanent/contract/temporary, full or part time, and pay with its period (a £600-a-day contract shows "£600 per day", never an annual estimate). Correct any of them under **Edit → Details read from the advert**. Flags to check: **Pay period worked out from the amount**, **Pay period not stated**, **UK eligibility read from the advert**. |
| Programme reporting | **Insights** tab: Opportunity performance (roles discovered, approved, saved, applications recorded, interviews secured, offers) for the last 30/90 days, 12 months or since launch, weekly charts, results by category, and Fellow feedback on role quality. Applications and interviews are what Fellows record themselves, so treat them as a minimum. |
| Reports from Fellows | **Insights → Reports from Fellows**: each reported role with the reasons and notes. Check the advert, fix it (Edit) or take it off the board (Remove from Board), then close the report with **Fixed**, **Removed** or **No issue**. Reported roles also carry the **Reported by a Fellow** flag. |
| Who did what | **Insights → Activity log**: who approved, edited, removed or deleted each role, and when. Tick *Include automatic changes* to see discovery and expiry too. |
| Discovery health | Check **Discovery Runs** for failed runs; GitHub emails failures (below). |
| Fellows interviewing | **Insights → Fellows interviewing** lists each Fellow who has set a role to Interviewing, so the team can help them prepare. |
| Help, Privacy and contact | Public pages at `/help` and `/privacy`. Set the contact address in **Settings → Help and privacy contact**; until then the pages show no email. Have the programme lead review the Privacy page (add retention and data-controller details) before launch. |
| Fit score | "N% fit" measures only how closely a role matches the fellowship (role, category, skills, level, experience, location, UK eligibility, barriers). Open a role → **How the fit score is made up**. |
| Clear out closed roles | Review → Rejected, Expired or Removed: **Delete** on a role, or **Delete All** for the whole list. They leave the admin portal but stay in the database, so discovery never adds them again. Live and pending roles cannot be deleted. |
| Sort roles | Fellows: **Sort by** under the filters (Most relevant, Newest = most recently posted by the employer or job board, Deadline: closing soonest, Deadline: closing latest). Admins: Review → **Filters** → Sort by (same options; Newest = newest added to the database). Roles with no closing date always sort last. |
| Closing dates | Shown on each role ("Closes 4 Jan 2027 · 19 days left"). Taken from the source when it gives one, otherwise read from an explicit phrase in the advert ("Closing date: …"). Dates read from the advert are flagged **Closing date read from the advert: check it**. Nothing is guessed when no date is stated. |
| Sources needing attention | Sources → "Needs attention" (enabled sources whose last run failed, with a plain-English hint) |
| Weekly email/WhatsApp text | **Weekly Update** tab: edit either draft, then Copy and send yourself. Edits are kept in your browser for that set of roles; **Reset** restores the generated text. |
| Invite Fellows or administrators | People tab → Invite: paste emails, choose Fellow or Administrator. Results show per address. |
| See who has joined | People tab: "Invited, not signed in yet" / "Joined" (with last sign-in) |
| Give someone both Fellow and admin access | People → **Give Admin Access** (or invite as "Fellow + Administrator"). Admins always keep the Fellow board, including "Did you apply?" tracking, and switch with **Fellow View / Admin View** at the top. **Remove Admin Access** leaves them a Fellow. |
| Turn someone's access off / back on, change role | People tab, on their row (asks you to confirm). You cannot turn yourself off or remove the last administrator. |
| Delete someone and their email completely | People tab: first **Turn Off Access**, then **Delete Permanently** and type their email to confirm. Cannot be undone; re-invite to give access again. |
| Role categories and search keywords | Settings tab → Role categories: titles, match phrases, search phrases, on/off, order |
| Freshness (18 days), deadline buffer (7 days), link checks | Settings tab → Freshness and checks |
| Locations and opportunity types kept | Settings tab → Eligibility. Defaults are the agreed criteria; outside the UK can never be chosen. |

Everything is now in the Lovable admin; the `web/` admin remains as a fallback. Source research:
`docs/10_SOURCE_FEASIBILITY.md`. Before go-live: `docs/11_PRODUCTION_READINESS.md`.

## What the match % means

The percentage on each role in Review is an **internal score from 0 to 100** that orders the queue so the most
promising roles come first. Fellows never see it, and it never publishes anything. It is worked out by fixed rules
when discovery finds the role, **not by AI**, so it needs no AI service, API key or cost to stay up to date. Points are
added for:

| Points | For |
|---|---|
| up to 35 | the title matches a category's agreed job title (35) or one of its match phrases (25) |
| up to 10 | a core category (AI adoption, AI operations, digital transformation, automation, no-code) |
| up to 10 | entry or junior level (mid-level 6) |
| 10 | London, North West England or remote with UK eligibility |
| up to 10 | posted in the last 7 days (older 6; unknown 2) |
| up to 5 | a closing date at least 14 days away |
| up to 15 | training-related words in the advert (automation, Power Platform, Copilot, workflow, change management…) |
| 5 | listed on the employer's own job board |
| 3 | "training provided" / "no experience required" |
| minus up to 12 | 3 for each thing to check (unclear location, unknown posting date…) |

It is recalculated each time discovery sees the role again. Change what it rewards by editing role categories in
Settings. Roles you add by hand have no score.

## Weekly routine (target: under 45 minutes)

1. **Every day: discovery runs automatically** (06:17 UTC). To run it at another time: **Overview → Run discovery now**.
   Check **Discovery runs**: *Completed* is good; *Partial failure* means one source failed but the others worked
   (see "Per source"); *Failed* means nothing ran (see Problems below).
2. **Review the queue** (**Review queue**, about 10–15 minutes). Highest internal score first. Scores are for admins only.
   - Obvious mismatch (wrong field, senior, not UK)? Click **Reject** in the list.
   - Otherwise open the application link and check it yourself: employer is legitimate (recruitment agencies
     are fine) · link works · role is still open · closing date valid · open to UK-based applicants.
     If any of these is a clear *no*, click **Reject**.
   - Fix anything wrong with **Edit details** first (e.g. add the closing date from the advert). Your edits are
     kept even when discovery sees the job again.
   - Click **Approve**. There are no extra questions: the role appears on the Fellows' board immediately.
     Published by mistake? **Remove from Board**, then **Restore** sends it back to review.
3. **Glance at the board** (**Job board**) as Fellows see it. Expired roles disappear by themselves when the closing
   date passes or the employer removes the advert. Remove a role early with **Unpublish / archive** on its page.
4. **Weekly email/WhatsApp update:** written by the team. Use **All jobs → Published** to pick the best 8–10 new roles.

Flags you will see: *Posting date unknown*, *No closing date*, *UK eligibility unclear* (e.g. "Europe"),
*Location unclear*, *Possible duplicate* (same company and title from another source), *Link not verified*
(site blocked the automatic check: open it yourself), *Link broken*.

## Adding roles by hand

From email alerts (LinkedIn, Indeed, Glassdoor), employer partners or careers pages: **Review queue → Add a job manually**.
Paste the details and the employer's application link, then approve it as usual.

## Sources

**Sources** lists every source. All start **Off**. Before enabling one, check its terms allow automated access and
redistribution, note the attribution it requires, and its rate limits, then record what you checked in its **Settings
→ Notes**. Enable it with the confirmation tick. To follow a specific employer that uses Greenhouse, Lever, Ashby or
SmartRecruiters: **Add an employer job board** with the board name from the advert link (e.g. `jobs.lever.co/acme` →
`acme`). If a source keeps failing, **Disable** it; the others continue.

Discovery rules (maximum role age 18 days, minimum 7 days before closing, etc.) and the **role families** (job titles
and search phrases) are in **Settings**.

## Priority employers

Each discovery run first searches Adzuna for every switched-on priority employer by **company**, and only keeps adverts
whose company name is one of that employer's names (legal endings such as Ltd or LLP are ignored). An agency advert that
just mentions the employer is not kept. Kept roles go through the same rules as every other role (location,
seniority, role category, freshness, duplicates) and arrive in Review with a **Priority Employer** badge. Most of these
employers' adverts are operations, sales or engineering roles, so few will match the role categories. That is expected.

- **Working** means a real search returned that employer's adverts. **Working, no current adverts** means the search worked
  but found none. **Not tested yet** means it has not been searched since it was added or changed.
- **Manual only** (Meta, Akamai, Snap): Adzuna has no listing under their name and their careers sites do not allow
  automated collection. Set up a job alert on their careers site (mark Careers alert as **Set up**) and add good roles with
  **Add Opportunity**; they get the badge automatically.
- **PwC UK** has no adverts on Adzuna. It is searched on Reed only once a Reed API key is added.
- **Visa** has an official SmartRecruiters board in Sources (off until you confirm its terms there).
- Adzuna's names must match Adzuna exactly (e.g. "NatWest", "BT Group"). If Adzuna does not know a name, the card says so.

## People and access

Access is invite-only. **People → Invite**: paste one email per line, choose Fellow or Administrator, then either **Send Email Invitations** (needs email/SMTP set up) or, for one person, **Create Invitation Link**: copy the one-time link and send it to them privately (direct message or your own email). Links work once and expire after 24 hours.
Fellows set a password from the email and can then browse, search, filter and open roles, and apply on the employer's
site. **Turn off access** removes someone immediately; **Restore access** undoes it. Forgotten passwords: "Forgotten
your password?" on the sign-in page. The platform stores only email, optional name and role (no CVs or programme data).

## Problems

| You see | Do this |
|---|---|
| Run *Failed* / *Partial failure* | Read the error on Discovery runs. Usually an expired API key or a source being down. Run again later; re-running never duplicates jobs or undoes decisions. |
| "GitHub is not configured" / run will not start | Use GitHub → Actions → *Job discovery* → Run workflow; ask the technical owner to renew the GitHub token. |
| Nothing new in the queue | Check at least one source is enabled and the latest run completed. Quiet weeks happen. |
| Invitation email not received | Check spam, or use **New Invitation Link** next to their name and send them the link privately. Ask the technical owner to check the email (SMTP) settings. |
| A Fellow cannot sign in or forgot their password | People → **Password Reset Link** next to their name → **Create link** → **Copy**, and send it to them privately. It works once, for 24 hours; their old password stops working when they set a new one. |
| A Fellow reports a dead link | Insights → Reports from Fellows: check the advert, **Remove from Board** if it is gone, then close the report. |
| Discovery has not run | Open **Discovery Runs** for the error. If the daily run has not completed, check GitHub → Actions → *Job discovery* (GitHub pauses schedules after 60 days without commits: press *Enable workflow*). |

### Get an email when scheduled discovery fails

GitHub emails people about failed workflow runs; no extra service is needed. Each administrator who should be told:

1. Must be able to see the repository on GitHub (ask the technical owner to add them, read access is enough).
2. GitHub → profile picture → **Settings** → **Notifications** → **System** → **Actions**: tick **Email** and
   **Only notify for failed workflows**.
3. GitHub sends failure emails for *scheduled* runs to the person who last changed the schedule (the `cron` line in
   `.github/workflows/discovery.yml`), and for manual runs to whoever started them. So the administrator who should
   hear about failures should be the last person to edit that line (the technical owner can make a one-line commit
   from their account). Check the current recipient in GitHub's documentation if this changes.

Everyone else can check **Discovery Runs** in Admin.

Technical details, deployment and recovery: `docs/SETUP.md`. Developer notes: `docs/DEVELOPER_GUIDE.md`.
