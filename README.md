# GameNight

Game night tracker for groups of friends: whose turn it is, the scores and the table. See [PLAN.md](PLAN.md) for the product and [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md) for how it is built. [docs/walkthrough/index.html](docs/walkthrough/index.html) shows every feature screen by screen (download the folder and open the page in a browser).

| Folder | What it is |
|---|---|
| `frontend/` | Next.js app. Talks to Supabase directly with the Supabase SDK. |
| `frontend/src/lib/game/` | Ratings, Goal Points, the turn queue, streaks and badges, worked out from match history |
| `supabase/migrations/` | Tables, row-level security, and one database function per change the app can make |
| `frontend/src/lib/game/card-games.ts` | Card games (UNO, Rung...): finishing-order results and one rating table per game |
| `frontend/src/lib/game/cards.ts` | Result cards, session recaps, season cards and the public page, worked out from match history |
| `frontend/src/lib/card-image.tsx` | Draws a shared card as a PNG on the server (`/s/<code>/image`), with the Geist fonts in `frontend/assets/fonts` |
| `frontend/src/lib/game/confirm.ts`, `ready.ts`, `global.ts`, `scan.ts` | Confirmation and disputes, "Ready to play", the global rating, and reading a full-time photo |

Signed-in pages for global play: `/global` (profile, challenges, global table) and `/u/<username>` (profile, challenge, block, report). Reports are stored in the `reports` table, readable only by the database owner in the Supabase dashboard.

`/account` (opened from your avatar): change your username, sign out, or delete your account. A deleted account's players stay in their groups as guests (`delete_account`).

Photo entry reads the photo on the phone with Tesseract.js; the photo is not uploaded. Its engine and English data are downloaded from jsDelivr on first use.

Public pages, open without signing in: `/s/<code>` is one shared card, `/p/<group id>` is a group's public page (only while every member with an account has agreed).

## Run locally

Needs Node.js 22 or later, Docker and the [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
supabase start          # local Supabase on http://127.0.0.1:54421, applies the migrations
cd frontend
cp .env.example .env.local   # then fill in the values from `supabase status` (see below)
npm install
npm run dev             # http://localhost:3000
```

For local `.env.local`, copy these values from `supabase status -o env` (the same keys `supabase start` printed), and set `NEXT_PUBLIC_EMAIL_SIGN_IN=1`:

| `.env.local` | From `supabase status -o env` |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `API_URL` (http://127.0.0.1:54421) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `PUBLISHABLE_KEY` |
| `SUPABASE_SECRET_KEY` | `SECRET_KEY`. Don't leave it empty: without it the app hides every Share button (player, rank, result and season cards). |

Google sign-in needs a Google OAuth client, so locally you sign in with an email code instead: the code arrives in Mailpit at http://127.0.0.1:54424.

The local keys are the same for everyone and nothing has to be shared between teammates; `supabase status` prints them again at any time. The local database starts empty: sign in, choose a username and create a group. If the sign-in email has a link instead of a code, open the link in the same browser.

After pulling a new migration, or changing one, run `supabase db reset` to rebuild the local database. This deletes the local data.

## Checks

```bash
cd frontend
npm run lint
npm run typecheck
npm test               # game logic: ratings, queue, streaks, badges
npm run test:db        # the rules in the database, as real signed-in users (needs `supabase start`)
npm run test:smoke     # every page in a browser, computer and phone (needs `supabase start` and `npm run build`)
npm run build
```

GitHub Actions runs all of these, `test:db` and `test:smoke` included, on every pull request and every push to `main` ([.github/workflows/ci.yml](.github/workflows/ci.yml)). Work on a branch and open a pull request; merge once the checks are green.

`npm run test:db` and `npm run test:smoke` need `frontend/.env.test.local` with `SUPABASE_SECRET_KEY` (the local secret key from `supabase start`), used only to create test users.

## Environment variables

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| `NEXT_PUBLIC_SITE_URL` | The site's address, such as `https://gamenight.example`. Used for links on shared cards and link previews. On Vercel the production domain is used when unset. |
| `NEXT_PUBLIC_GOOGLE_SIGN_IN` | `1` to show "Continue with Google" (needs Google set up in Supabase). Unset: email and password only. |
| `NEXT_PUBLIC_EMAIL_SIGN_IN` | `1` for local testing only. Leave unset in production. |
| `SUPABASE_SECRET_KEY` | **Server only, never `NEXT_PUBLIC_`.** The Supabase secret key, used by `/api/share` to save shared cards it has built from real results. Without it, the Share buttons are hidden (`GET /api/share` says `{"configured": false}`). Locally, the secret key `supabase start` printed. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Push notifications: the public key of a VAPID key pair (see below). Built into the app, so set it before `npm run build`. Unset: no "Turn on notifications". |
| `VAPID_PRIVATE_KEY` | **Server only.** The private key of the same pair, used by `/api/push` to sign notifications. Needs `SUPABASE_SECRET_KEY` too. |

## Push notifications

The database queues a notification when something happens to someone (a friend request, a challenge, a dispute, a join request). The app of whoever caused it then calls `/api/push`, which sends the queue to every phone the person turned notifications on for. `test:db` checks the queue and who gets what; the steps below check the browser end.

**Make a key pair** (once per environment; never commit it):

```bash
cd frontend
npx web-push generate-vapid-keys
```

**Try it locally** (Chrome on a computer; not in a private window, where Chrome has no push):

```bash
npm run build                                    # with NEXT_PUBLIC_VAPID_PUBLIC_KEY set, inline or in .env.local
NEXT_PUBLIC_VAPID_PUBLIC_KEY=<public> VAPID_PRIVATE_KEY=<private> \
  SUPABASE_SECRET_KEY=$(cd .. && supabase status -o json | jq -r .SECRET_KEY) npx next start -p 3300
```

1. Sign in as one user at http://localhost:3300, and on My groups tap **Turn on notifications** and allow them. The `push_subscriptions` table now has a row for that user (Supabase Studio, http://127.0.0.1:54423).
2. In another browser, sign in as a second user and send the first a friend request, a challenge, or dispute a match they're in.
3. A notification appears for the first user. Tapping it opens GameNight on the right page (Friends, Global or the group).

Installed apps: Android gets notifications from Chrome. iPhone needs iOS 16.4 or later and GameNight added to the Home Screen first; then turn notifications on inside the installed app.

## Deploy

1. Create a Supabase project. Link it and push the migrations: `supabase link --project-ref <ref>` then `supabase db push`.
   After that, new migrations go live by themselves: the **Deploy database** workflow runs `supabase db push` each time CI passes on `main`. It needs three repository secrets (GitHub > Settings > Secrets and variables > Actions): `SUPABASE_ACCESS_TOKEN` (a personal access token from supabase.com/dashboard/account/tokens), `SUPABASE_DB_PASSWORD` (the database password) and `SUPABASE_PROJECT_ID` (the project ref in `https://<ref>.supabase.co`). Until they are set it fails (a red run), so a live database left behind the app does not go unnoticed. It can also be run by hand from the Actions tab, with a dry run that only lists what it would apply.
2. In Supabase, under Authentication: switch on Google with a Google OAuth client ID and secret, and add `https://<your domain>/auth/callback` and `http://localhost:3000/auth/callback` to the redirect URLs. Set the site URL to the production URL.
3. Create one Vercel project with Root Directory `frontend`, the two `NEXT_PUBLIC_SUPABASE_*` variables, and `SUPABASE_SECRET_KEY` (the project's secret key, for sharing cards; keep it out of anything `NEXT_PUBLIC_`). The old backend Vercel project is no longer used.
4. For push notifications, add `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` from a key pair made for production (see Push notifications), then redeploy: the public key is built into the app.
