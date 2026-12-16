# Frontier Job Board: web (fallback frontend)

Next.js 16 + Tailwind 4. Fellow job board (`/jobs`) and admin portal (`/admin`) on top of the shared Supabase backend.
This app holds no business rules or secrets; see `../docs/BACKEND_CONTRACT.md` and `../docs/DEVELOPER_GUIDE.md`.

```bash
cp .env.example .env.local   # NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY
npm install
npm run dev                  # http://localhost:3000
npm run lint && npm run typecheck && npm run build
```

Deploy on Vercel with Root Directory `web` (see `../docs/SETUP.md`). Next.js 16 differs from older versions: read
`AGENTS.md` and `node_modules/next/dist/docs/` before changing framework-level code.
