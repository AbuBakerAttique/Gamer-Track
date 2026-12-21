# GameNight

Game night tracker for groups of friends: whose turn it is, the scores and the table. See [PLAN.md](PLAN.md) for the product and [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md) for how it is built.

| Folder | What it is |
|---|---|
| `frontend/` | Next.js app. Talks to Supabase directly with the Supabase SDK. |
| `frontend/src/lib/game/` | Ratings, Goal Points, the turn queue, streaks and badges, worked out from match history |
| `supabase/migrations/` | Tables, row-level security, and one database function per change the app can make |

## Run locally

Needs Node.js 22 or later, Docker and the [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
supabase start          # local Supabase on http://127.0.0.1:54421, applies the migrations
cd frontend
cp .env.example .env.local   # then fill in the values `supabase start` printed
npm install
npm run dev             # http://localhost:3000
```

For local `.env.local`, use the API URL and publishable key that `supabase start` prints, and set `NEXT_PUBLIC_EMAIL_SIGN_IN=1`. Google sign-in needs a Google OAuth client, so locally you sign in with an email code instead: the code arrives in Mailpit at http://127.0.0.1:54424.

After changing a migration, run `supabase db reset` to rebuild the local database.

## Checks

```bash
cd frontend
npm run lint
npm run typecheck
npm test               # game logic: ratings, queue, streaks, badges
npm run test:db        # the rules in the database, as real signed-in users (needs `supabase start`)
npm run build
```

`npm run test:db` needs `frontend/.env.test.local` with `SUPABASE_SECRET_KEY` (the local secret key from `supabase start`), used only to create test users.

## Environment variables

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| `NEXT_PUBLIC_EMAIL_SIGN_IN` | `1` for local testing only. Leave unset in production. |

## Deploy

1. Create a Supabase project. Link it and push the migrations: `supabase link --project-ref <ref>` then `supabase db push`.
2. In Supabase, under Authentication: switch on Google with a Google OAuth client ID and secret, and add `https://<your domain>/auth/callback` and `http://localhost:3000/auth/callback` to the redirect URLs. Set the site URL to the production URL.
3. Create one Vercel project with Root Directory `frontend` and the two `NEXT_PUBLIC_SUPABASE_*` variables. The old backend Vercel project is no longer used.
