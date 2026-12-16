# Frontier Job Board

Authenticated job board for the **Women into Frontier Tech** fellowship, run by the Girls Talk team.

- **Discovery** (Python, GitHub Actions): fetches permitted job sources weekly, filters roles to the agreed role families,
  locations (London, North West England, UK-eligible remote), entry-to-mid level, posted within 18 days and at least
  7 days before closing, removes duplicates, and queues them for review.
- **Review** (admin portal): every role is checked against an approval checklist before publication. Expired roles are
  hidden automatically when that can be verified.
- **Fellows** (web): sign in, browse/search/filter live roles, and apply on the employer's own site.

| Folder | Contents |
|---|---|
| `supabase/` | Database migrations, security tests, Edge Functions |
| `ingestion/` | Discovery engine and its tests |
| `web/` | Next.js frontend (Fellow board + admin portal), deployable to Vercel |
| `docs/` | [Setup & recovery](docs/SETUP.md) · [Operating guide](docs/OPERATING_GUIDE.md) · [Backend contract](docs/BACKEND_CONTRACT.md) · [Acceptance tests](docs/ACCEPTANCE_TESTS.md) · requirements workbook |

Developers: start with [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md).

```bash
cd supabase/tests && npm install && npm test          # database security tests
cd ingestion && pip install -r requirements-dev.txt && python -m pytest -q
cd web && cp .env.example .env.local && npm install && npm run dev
```
