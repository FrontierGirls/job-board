# Frontier Opportunity Compass

Build a clean, modern web application for Frontier Jobs (for the Women into Frontier Tech Fellowship).

Brand & Visual Style:

Aqua: #90EBFE

Spring Green: #6AFFAD

Bubblegum: #FF90FE

Sunshine: #FFEB69

Near Black: #0C0E0F

White: #FFFFFF

Clean, responsive dashboard layout with a top bar showing "Frontier Jobs" (with space for the Frontier logo) and summary KPI cards: Total Discovered (10), Approved for Weekly Update, Pending Review, and Expiring Soon.

Pre-populated Mock Data (10 realistic UK entry-to-mid-level tech roles):
Include realistic UK roles across London, North West England, and UK Remote (e.g., AI Implementation Analyst, AI Operations Analyst, Digital Transformation Analyst, Junior Technology Consultant, Business Analyst, Automation Specialist, No-Code Developer, Data & AI Analyst, AI Product Associate, Responsible AI Analyst). Make 3 Approved, 6 Pending Review, and 1 Expired/Rejected. Include 2 roles with "Deadline not stated" and 8 with valid deadlines 8–20 days out.

Core Features:

Search & Multi-Filter Bar:

Instant keyword search (searches title, company, and summary).

Dropdown/pill filters for Role Family, Location (London, North West England, UK Remote), Opportunity Type (Job, Internship, Placement, Fellowship, Contract, Freelance), Deadline Status (7+ Days Left, Missing Deadline, Expired), and Approval Status (All, Pending Review, Approved, Rejected).

"Reset Filters" button and clean empty state.

Opportunity Cards & Detail Drawer:

Cards show: Job Title, Company, Location badge, Opportunity Type, Role Family tag, Fit Score pill (e.g. 92% Match), Posted Date (within last 18 days), Deadline badge, 2-sentence AI summary, and "View Listing" link.

Clicking a card opens a slide-over detail drawer showing full description, eligibility notes, and verification badges (Legitimate Employer, Working Link, Live Role).

Approval Controls & Weekly Update Draft Generator:

Each card has working Approve and Reject buttons that update the card status and top KPI counts live.

Include a prominent "Generate Weekly Update Drafts" button/tab that takes all Approved roles and displays two copy-ready drafts with "Copy" buttons:

Weekly Email Draft (formatted digest for Fellows)

Weekly WhatsApp Update Draft (concise bullet list with links)

Do not invent Fellow personal data, CRM records, or automated publishing/sending without human approval.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://frontier-opportunity-compass.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/d0c62cc8-6c3d-4832-922d-e6eaafe81e57).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
