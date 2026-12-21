# BaariBoard

Game night tracker for groups of friends. See [PLAN.md](PLAN.md).

| Folder | What it is |
|---|---|
| `frontend/` | Next.js app (the screens) |
| `backend/` | Hono API (groups, matches, rankings, turn queue) |

## Run locally

Needs Node.js 22. Use two terminals.

```bash
cd backend
npm install
npm run dev      # http://localhost:4000
```

```bash
cd frontend
npm install
npm run dev      # http://localhost:3000
```

Tests: `cd backend && npm test`

## Current limits

- No sign-in yet: anyone who can reach the API can change any group.
- Data is kept in `backend/data.json` until Supabase is set up. Do not rely on it in a deployed copy, where it is lost.

## Deploy on Vercel

Create two projects from this repository:

| Project | Root Directory | Environment variable |
|---|---|---|
| Frontend | `frontend` | `NEXT_PUBLIC_API_URL` = backend URL |
| Backend | `backend` | `FRONTEND_URL` = frontend URL, without a trailing slash |
