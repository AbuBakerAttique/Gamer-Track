# GameNight plan

Game night  tracker for groups of friends. One phone runs the night: it says whose turn it is, records the scores and keeps a live table. Nobody else has to sign up.

Built for friends playing EA FC (FIFA 26/27) on one console in one room, 1v1 and 2v2. It also keeps tables for board and card games (Ludo, UNO, Rung...) and has a global table for 1v1 games online.

<p>
  <img src="docs/screenshots/desktop-tonight.jpg" alt="A live game night on a computer: who is playing now, why, who waits next, and tonight's results" width="100%">
</p>

More reading: [PLAN.md](PLAN.md) (the product and its rules), [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md) (how it is built), [docs/walkthrough/index.html](docs/walkthrough/index.html) (each feature screen by screen; download the folder and open the page in a browser).

**Contents:** [Screenshots](#screenshots) · [Features](#features) · [Who uses it](#who-uses-it) · [Use cases](#use-cases) · [Architecture](#architecture) · [Data model](#data-model) · [Code map](#code-map) · [Run locally](#run-locally) · [Checks](#checks) · [Environment variables](#environment-variables) · [Push notifications](#push-notifications) · [Deploy](#deploy)

## Screenshots

Taken on a local test run, 24 December 2026, in the current look: black and white, with yellow only for what matters right now (a live match, first place, rating gains). Players and groups are test data.

**On a phone**

| Tonight | Table | Matches |
|---|---|---|
| <img src="docs/screenshots/tonight.jpg" width="250" alt="Tonight tab: now playing, why, skip or change players"> | <img src="docs/screenshots/table.jpg" width="250" alt="Table tab: monthly rating with titles"> | <img src="docs/screenshots/matches.jpg" width="250" alt="Matches tab: results with edit and share"> |
| **Confirm or dispute** | **Players** | **Player page** |
| <img src="docs/screenshots/to-confirm.jpg" width="250" alt="Results waiting for the player to confirm, and a friend request"> | <img src="docs/screenshots/players.jpg" width="250" alt="Players tab: rating and badges won"> | <img src="docs/screenshots/player.jpg" width="250" alt="One player's ratings, record and streaks"> |
| **Badges** | **Global** | **Challenge from the global table** |
| <img src="docs/screenshots/badges.jpg" width="250" alt="Badges tab: who in the group earned each badge"> | <img src="docs/screenshots/global.jpg" width="250" alt="Global: profile, share cards, challenges, global table"> | <img src="docs/screenshots/challenge.jpg" width="250" alt="Challenge a player straight from the global table"> |
| **Global profile** (challenge, add friend) | **Friends** | **Badges page** (medal in the menu) |
| <img src="docs/screenshots/profile.jpg" width="250" alt="A player's global profile: challenge, add friend, block, report"> | <img src="docs/screenshots/friends.jpg" width="250" alt="Friends: QR code, scan, username"> | <img src="docs/screenshots/badges-page-phone.jpg" width="250" alt="Every badge: the ones you won are lit, the rest blurred"> |
| **Settings (admins)** | | |
| <img src="docs/screenshots/settings.jpg" width="250" alt="Group settings: name, half length, win limit"> | | |

**On a computer and a TV**

| Start tonight | TV mode |
|---|---|
| <img src="docs/screenshots/start-tonight.jpg" alt="Start tonight: who is here, how turns work, match type"> | <img src="docs/screenshots/tv.jpg" alt="TV mode: now playing, next up, tonight and the table"> |
| **Landing page** | **Badges page** |
| <img src="docs/screenshots/landing.jpg" alt="Landing page with sign up"> | <img src="docs/screenshots/badges-page.jpg" alt="Badges page: every badge and title"> |

**Share cards** (made on the server as pictures, for the group chat and stories)

| Result card | Recap card | Player card |
|---|---|---|
| <img src="docs/screenshots/result-card.jpg" alt="Result card: score and rating changes"> | <img src="docs/screenshots/recap-card.jpg" alt="Session recap card: results and table after tonight"> | <img src="docs/screenshots/player-card.jpg" width="200" alt="Player card for stories and status"> |

## Features

### Game night
- **Sessions.** An admin starts the night, ticks who is here and picks how turns work. Players with an account can mark themselves present.
- **Turn queue** with four rules: *winner stays on* (the winner sits out after a set number of wins, 3 by default), *fair rotation* (fewest matches, then longest wait, then a new opponent, then a close rating), *round robin* and *random* (any players who are here, drawn again after each result). An admin can also tap **Random match** on a live session to draw the next match at random, under any rule. Every suggestion says why, e.g. "Hamza won the last match and stays on. Ali has waited longest."
- **Skip** or **change players** by hand, on the Tonight tab or on the TV (when someone is on a call or has gone). The change shows on every phone and the TV. In 2v2 the app picks the split with the smallest rating gap; with only four players in winner stays on, partners change each match.
- **Enter a result in seconds:** the players are already filled in. Clubs and half length (3 to 6 minutes) are optional. A level score asks whether it went to penalties, and then for the **penalty score** (e.g. 4-3), which decides the winner. History and the TV show "won on penalties 4-3".
- **Score from a photo:** photograph the full-time screen and the score and clubs fill in. Read on the phone with Tesseract.js; the photo is not uploaded and it costs nothing.
- **TV mode** (`/groups/<id>/tv`): who is on, who is next, tonight's results and the table on a big screen. Admins can enter the result, draw a random match or change players from the TV.
- **Live on every phone** through Supabase Realtime, and the last data stays readable offline.

### Tables and ratings
- **Rating table**: everyone starts at 0; **+5 for every goal you score, +10 for a win, −10 for a loss** (a draw is just the goals; a shootout does not change the rating). And a **Goal Points** table (win 3, draw 1, plus 1 per goal). Separate for 1v1 and 2v2.
- The table shows played, W-D-L, **Goals** (total goals scored), goal difference and rating.
- Goals are adjusted for half length, so 6-minute halves and 4-minute halves compare fairly.
- **Monthly seasons.** Ratings start again at 0 on the 1st. Past months, champions and an all-time table are kept, and every player gets a **season card** (rating, record, best win, biggest rival).
- Ratings, tables, streaks and badges are never stored: they are worked out from match history, so editing or deleting a match fixes everything at once.
- The **How points work** page (trophy in the menu, `/rules`) explains it all as short lists.

### Streaks, badges and titles
- **Streaks:** wins in a row, unbeaten, and weeks in a row with a match.
- **100 badges**, given out by the app after every match and kept for good: match and win milestones, hat-tricks up to Perfect 10, clean sheets, big wins, rivalries, teammates, shootouts, Perfect Night, Streak Ender, Season Champion, Dynasty and more.
- **9 titles** with one holder at a time: Champion, On Fire, Top Scorer, Golden Boot, Brick Wall, Giant Killer, Grinder, Best Duo, and Wooden Spoon if the group turns on banter badges.
- Who can see them: everyone, signed in or not, sees the full list and how to earn each one on the **Badges** page (`/badges`, the medal in the side menu and the phone tab bar). Members see who in their group has each badge on the group's **Badges** tab (badges nobody has yet are blurred), and each player's badges on their page.

### Groups and people
- **Guests:** a name the admin types in. A guest has a rating and full history, and can **claim** it later by joining with the invite link.
- **Invite link and QR code** (full screen, or save the picture). Admins can reset the link and can choose to approve each join.
- **Roles:** admin and member; more than one admin; merge a guest typed twice; remove and restore players.
- **Confirm and dispute:** a result counts at once and confirms itself after 24 hours. A disputed result leaves the table until an admin settles it.
- **Friends:** add by QR code or username, then add a friend straight into a group.
- **Chain Five:** a board-and-card game the group plays online, each player on their own phone (the Chain Five tab). 2 to 12 players, up to 3 on their own or 2 to 3 teams; play a card, place a chip, make lines of five; Jacks are wild or take a chip off. The database deals, keeps every hand secret and checks each move Points: +5 a line of five, +5 for a win, −5 for a loss, in a monthly and an all-time table, and a global Chain Five table. It is **off for new groups**: an admin turns it on in Settings (a FIFA-only group never sees it).
- **Other games:** an admin adds Ludo, Carrom, Chess, UNO, Teen Patti, Rung, Spades, Tekken... or any name. Only the finishing order is saved, and each game has its own rating table.

### Sharing and going public
- **Share cards** with a short link (`/s/<code>`): a result, the night's recap, a season card, and a player card or rank card sized for stories and status. In WhatsApp the link preview is the card.
- **Public group page** (`/p/<id>`): only when every member with an account agrees. Guests are never named.

### Global play
- **Public profile** (18 and over) with country and optional PSN ID, and a **global table** with a country filter.
- **Challenge** any public player, straight from their row in the global table or from their profile. No PSN ID is needed; once a challenge is accepted, each player sees the other's PSN ID only if they added one.
- **Add friend** from any player's global profile.
- Counts confirmed challenges and group 1v1 games between two public players, at most 3 per pair a month.
- **Block and report** on every profile.

### App
- Installable on Android and iPhone (PWA), with **push notifications** for friend requests, challenges, disputes and join requests.
- Sign in with email and password, or Google. Pick the app's look (Black and white, Galaxy or Warm Sunset; kept on the device, see `frontend/src/lib/theme.ts`), change username or delete the account at `/account`; a deleted account's players stay in their groups as guests.

## Who uses it

| Role | Who | Can do |
|---|---|---|
| Visitor | No account | Landing page, How points work, a shared card, a public group page, the global table, an invite preview |
| Guest | A name in a group, no account | Be picked for matches, have a rating, badges and history. Cannot use the app until they claim the name |
| Member | Has an account and is in the group | See everything in their groups, mark themselves present, enter results for their own matches, confirm or dispute, share cards, leave |
| Admin | Member who runs the group | Plus: players, invite link, sessions and turn rule, edit or delete any match, settle disputes, other games, public page, make admins, delete the group |
| Global player | Member with a public profile | Challenge anyone, add friends from the global table, appear on it, block and report |

## Use cases

```mermaid
flowchart LR
  V([Visitor])
  M([Member])
  A([Admin])
  G([Global player])

  subgraph GameNight
    UC1(Read how points work, see every badge)
    UC2(Open a shared card or public page)
    UC3(Join with invite link or QR, claim a guest name)
    UC4(Mark myself present)
    UC5(Enter a result, or scan it from a photo)
    UC6(Confirm or dispute a result)
    UC7(See table, matches, players, badges)
    UC8(Share a result, recap or season card)
    UC9(Start and end a session, pick the turn rule)
    UC10(Manage players, invite, admins, games)
    UC11(Settle a dispute, edit or delete a match)
    UC12(Turn the public page on)
    UC13(Challenge a player, play on PS5)
    UC14(Block or report)
  end

  V --> UC1 & UC2 & UC3
  M --> UC4 & UC5 & UC6 & UC7 & UC8
  A --> UC9 & UC10 & UC11 & UC12
  G --> UC13 & UC14
```

Main flows, step by step (full list in [PLAN.md](PLAN.md#user-flows)):

1. **First game night.** Ali signs in, creates "Hostel 4B", types six names as guests, starts a session with the five who are here and picks winner stays on. The app says "Ali v Hamza". After each match Ali enters the score; the table updates and the next match appears. At the end he shares the recap card in the group chat. Only Ali has an account.
2. **A friend joins.** Ali shares the invite link. Hamza opens it, signs in, picks "Hamza" from "Are you one of these players?" and his guest history becomes his.
3. **A wrong score.** Bilal sees 4-1 for a match that ended 2-1, taps "That's wrong" and sets 2-1. The match leaves the table until an admin settles it; ratings are worked out again.
4. **End of the month.** The champion is recorded, everyone gets a season card, and ratings start again at 0.
5. **Online.** A player taps "Ready to play" (lasts 3 hours) and gets a suggested opponent. One player enters the score and the other confirms it.
6. **Global.** A player turns on a public profile, challenges someone from the global table, sees their PSN ID once accepted, plays, and both confirm the score.

## Architecture

No separate API server. The browser talks to Supabase directly; every rule is checked in the database.

```mermaid
flowchart TB
  subgraph Phone["Phone or computer (Next.js app, PWA)"]
    UI["Screens: React 19 + Tailwind 4"]
    LOGIC["lib/game: ratings, queue, streaks,<br/>badges, cards (pure functions)"]
    OCR["Tesseract.js: score from photo"]
    OFF["Offline copy in localStorage"]
    SW["Service worker: install, push"]
  end

  subgraph Vercel["Vercel (Next.js server)"]
    SHARE["/api/share: builds and saves share cards"]
    IMG["/s/code/image: card picture (PNG)"]
    PUSH["/api/push: sends web push"]
    PAGES["Server-rendered public pages<br/>/s, /p, /join, /u"]
  end

  subgraph Supabase
    AUTH["Auth: email, Google"]
    DB[("Postgres<br/>row-level security on every table")]
    RPC["Database functions:<br/>every change, with its rules"]
    RT["Realtime: 'changed' on group:id"]
  end

  UI --> LOGIC
  UI -- "reads (RLS)" --> DB
  UI -- "writes: supabase.rpc()" --> RPC --> DB
  DB -- "trigger" --> RT -- "reload" --> UI
  UI --> AUTH
  UI --> SHARE --> DB
  UI --> PUSH --> SW
  PAGES --> DB
```

How it fits together:

- **Reads** go through row-level security: members read only their own groups' rows. Signed-out visitors can only call a few functions (invite preview, public group, shared card, global table).
- **Writes** are always a Postgres function (`supabase.rpc`) that checks who is calling and the rules in [PLAN.md](PLAN.md). The browser cannot write a table directly.
- **Nothing derived is stored.** Tables, the turn queue, streaks and badges are worked out from match history in `frontend/src/lib/game/`, so edits and deletes are always safe.
- **Live updates:** a trigger on each table sends an empty `changed` event on the group's private channel, and open screens reload.
- **Share cards** are built on the server from real results (with the secret key), saved with a short code, and drawn as a PNG for link previews.
- **Push:** the database queues a notification; the app of whoever caused it calls `/api/push`, which signs it with the VAPID key and sends it.
- **Deploys:** CI on every pull request; migrations are pushed by hand with `supabase db push`, and Vercel deploys the app.

| Part | Choice |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, installable PWA |
| Data, sign-in, live updates | Supabase: Postgres, Auth, Realtime |
| Rules | SQL migrations in `supabase/migrations/`: tables, row-level security, one function per change |
| Hosting | Vercel |
| Other libraries | Tesseract.js (photo), jsQR and qrcode (QR), web-push |
| Tests | Node test runner (game logic), database rule tests as real users, Playwright (every page, phone and computer) |

## Data model

```mermaid
erDiagram
  profiles ||--o{ players : "is (when not a guest)"
  groups ||--o{ players : has
  groups ||--o{ sessions : has
  groups ||--o{ matches : has
  groups ||--o{ games : "other games"
  games ||--o{ card_results : has
  sessions ||--o{ matches : "played in"
  groups ||--o{ join_requests : has
  groups ||--o{ shares : "share cards"
  profiles ||--o{ challenges : "sends / receives"
  profiles ||--o{ friendships : has
  profiles ||--o{ push_subscriptions : has

  groups {
    uuid id
    text name
    int default_half_length
    int win_limit
    text invite_code
    bool join_approval
  }
  players {
    uuid id
    uuid group_id
    text name
    uuid user_id "empty for a guest"
    text role "admin or member"
  }
  sessions {
    uuid id
    text mode "winner, fair, round_robin"
    int size "1 or 2"
    uuid_array present
    timestamptz ended_at
  }
  matches {
    uuid id
    uuid_array side_a
    uuid_array side_b
    int goals_a
    int goals_b
    int half_length
    text club_a
    text club_b
  }
  profiles {
    uuid id
    text username
  }
```

A guest is a `players` row with no `user_id`. Claiming a guest sets its `user_id`, so the history stays with the player. The full schema is in [supabase/migrations/](supabase/migrations/).

## Code map

| Folder | What it is |
|---|---|
| `frontend/src/app/` | Pages: `/` (landing or My groups), `/groups/<id>` (Tonight, Table, Matches, Players, Chain Five, Badges, Settings), `/groups/<id>/tv`, `/join/<code>`, `/friends`, `/global`, `/u/<username>`, `/badges`, `/rules`, `/account`, public `/s/<code>` and `/p/<id>` |
| `frontend/src/lib/game/` | Ratings, Goal Points, the turn queue, streaks and badges, worked out from match history |
| `frontend/src/lib/game/badge-info.ts` | Every badge and title, with its icon and how to earn it |
| `frontend/src/lib/game/card-games.ts` | Other games (UNO, Rung...): finishing-order results and one rating table per game |
| `frontend/src/lib/game/cards.ts` | Result cards, session recaps, season cards and the public page, worked out from match history |
| `frontend/src/lib/game/confirm.ts`, `ready.ts`, `global.ts`, `scan.ts`, `tv.ts` | Confirmation and disputes, "Ready to play", the global rating, reading a full-time photo, TV mode |
| `frontend/src/lib/card-image.tsx` | Draws a shared card as a PNG on the server (`/s/<code>/image`), with the Geist fonts in `frontend/assets/fonts` |
| `frontend/src/app/api/` | `/api/share` (save share cards) and `/api/push` (send notifications) |
| `supabase/migrations/` | Tables, row-level security, and one database function per change the app can make |
| `frontend/test/`, `test-db/`, `e2e/` | Game logic tests, database rule tests, browser smoke tests |

Reports from `/u/<username>` are stored in the `reports` table, readable only by the database owner in the Supabase dashboard.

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
   Run `supabase db push` again whenever a change adds a new migration.
2. In Supabase, under Authentication: switch on Google with a Google OAuth client ID and secret, and add `https://<your domain>/auth/callback` and `http://localhost:3000/auth/callback` to the redirect URLs. Set the site URL to the production URL.
3. Create one Vercel project with Root Directory `frontend`, the two `NEXT_PUBLIC_SUPABASE_*` variables, and `SUPABASE_SECRET_KEY` (the project's secret key, for sharing cards; keep it out of anything `NEXT_PUBLIC_`). The old backend Vercel project is no longer used.
4. For push notifications, add `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` from a key pair made for production (see Push notifications), then redeploy: the public key is built into the app.
