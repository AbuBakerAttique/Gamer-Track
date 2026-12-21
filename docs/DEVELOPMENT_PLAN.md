# GameNight: development plan

This is the build brief for the next working session. It turns the working prototype on `main` into version 1 of [PLAN.md](../PLAN.md): real sign-in, a real database, invites, the full turn queue, and the new look.

PLAN.md says what the product is. This file says how to build it and in what order. Where the two disagree, PLAN.md wins on product rules and this file wins on engineering.

Written 21 December 2026 against commit `bca4243`.

## 1. Before starting: what is needed from the owner

The build cannot finish without items 1 and 2. Everything else has a default.

| # | Needed | Why | Default if not given |
|---|---|---|---|
| 1 | A Supabase project: project URL, publishable key, secret key, and the database password or a Supabase access token | Database, sign-in, realtime | None. Phases 1 to 3 can be built and tested against the in-memory store, but nothing can be deployed. |
| 2 | Google sign-in switched on in Supabase (a Google OAuth client ID and secret, entered in Supabase under Authentication) with `http://localhost:3000` and the production URL as allowed redirect URLs | Sign-in | None. Without it, build an email one-time-code sign-in for local testing only. |
| 3 | The two Vercel project URLs (frontend and backend), or confirmation that the session should not deploy | Environment variables, redirect URLs, CORS | Do not deploy. Leave a checklist. |
| 4 | Which look to follow: the motionsites.ai site itself, or one named template from its gallery | Section 6 | The site itself, as described in section 6. |
| 5 | Keep the current "night match" colours (dark green, lime, gold) or switch to neutral near-black | Section 6 | Keep lime and gold as accents on a near-black base. |
| 6 | Scope: version 1 only (PLAN.md build steps 1 to 7), or also seasons, streaks, badges and the profile screen | Phases 8 and 9 | Version 1 plus phase 8, because streaks and badges are worked out from match history and add no tables. |
| 7 | Who else is changing the repo during the build | Avoiding conflicts with Abubaker's work | Work on one branch, `build-v1`, and open one pull request. |

Secrets are given through `.env.local` files or pasted when asked. They are never committed.

## 2. Where the code is now

Two folders, deployed as two Vercel projects.

| Part | State |
|---|---|
| `frontend/` | Next.js 16.5.3, React 19.3.1, Tailwind 4.3.3. Two routes: `/` (group list and "new group" form) and `/groups/[id]` (four tabs: Tonight, Table, Matches, Players). All client components calling the API with `fetch`. |
| `backend/` | Hono 5 on Node. Data is one JSON file (`backend/data.json`, or `/tmp` on Vercel, where it is lost). |
| `backend/src/rankings.ts` | Elo (start 1000, K 32, margin x1 / x1.25 / x1.5), Goal Points, adjusted goals. Pure function over match history. |
| `backend/src/queue.ts` | Suggestion for fair rotation and winner stays on, 1v1 and 2v2, win limit fixed at 3, 2v2 split by smallest rating gap. |
| `backend/test/logic.test.ts` | 4 tests on rankings and the queue. |

What the prototype does not have:

- No sign-in. `GET /groups` returns every group to anyone, and anyone can change any group.
- No users, roles, guests-versus-members, invite link, QR code or claiming.
- No match editing, only delete. No round robin. No skip. Win limit is not a setting.
- No live updates; a second phone sees changes only on reload.
- Types are written twice (`backend/src/types.ts` and `frontend/src/lib/api.ts`).
- Half length defaults to the last match's value, not a group setting.

Keep `rankings.ts` and `queue.ts`. They are correct against PLAN.md and tested. Build around them.

## 3. Rules for the build session

- **Read the framework docs first.** `frontend/AGENTS.md` says this Next.js version differs from older ones. After `npm install`, read the relevant guides in `frontend/node_modules/next/dist/docs/` before writing any route, layout, metadata or config. Look up Supabase, Hono and any new library in current docs before using it.
- **Node.** The README says Node 22. Check `node -v` and say so if it differs.
- **Run before claiming.** After each phase: backend tests, backend typecheck, frontend lint, frontend build. At the end, click through section 8 in a browser at 390 px wide.
- **One branch, one pull request**, per PLAN.md's "Working together". No commit without being asked.
- **No new service.** Supabase and Vercel only. Photo entry and email are out of scope.
- **Do not change product rules.** If a rule in PLAN.md is unclear or looks wrong, stop and ask; do not invent one.

## 4. Target architecture

```
Browser (Next.js, frontend/)
  |  Supabase Auth in the browser: Google sign-in, holds the session
  |  every API call sends  Authorization: Bearer <access token>
  v
API (Hono, backend/)
  |  checks the token, checks the caller's role in the group, runs the rules
  |  reads and writes with the Supabase secret key
  v
Supabase Postgres          Supabase Realtime
  (tables in section 5)      (API sends "changed" on group:<id>; browsers refetch)
```

Decisions, with reasons:

- **The API stays the only writer.** The browser never writes to tables. This keeps every rule in one place and matches the code that exists.
- **Ratings are not stored.** Tables, streaks and badges are recalculated from match history on each read, as `rankings.ts` does now. This is what makes edit and delete safe. PLAN.md's line about saving "a match and its rating changes together in one database function" assumed stored ratings and no longer applies; update that line in PLAN.md as part of phase 1.
- **Token check.** Verify the Supabase access token in the API against the project's JWKS endpoint (`/auth/v1/.well-known/jwks.json`) with `jose`, checking issuer and audience. Confirm the project uses asymmetric signing keys; if it uses a shared secret, call Supabase's `auth.getUser(token)` instead.
- **Row-level security is on for every table with no policies**, so the publishable key can read nothing. The API uses the secret key. This is defence in depth, not the main check.
- **Live updates by broadcast.** After every successful write, the API sends one message, event `changed`, on channel `group:<group id>` using `channel.httpSend()` (needs `supabase-js` 2.76.0 or later). Browsers subscribed to that channel refetch `GET /groups/:id`. The payload is empty, so the channel carries no data. The group id is a random UUID; treat it as unguessable, not secret.
- **A store interface.** Put all data access behind one interface with two implementations: Supabase, and in-memory for tests and for local work without keys. Delete the JSON file store.
- **One set of types.** Create `shared/types.ts` at the repo root and import it from both sides. Check that both Vercel projects can still build with a file outside their root directory; if not, keep one copy in `backend/` and generate the other with a script.

## 5. Data model

```sql
profiles      id uuid pk (= auth user id), username text unique (3-20, a-z 0-9 _),
              display_name text, created_at

groups        id uuid pk, name text, created_by uuid -> profiles,
              default_half_length int default 4  (3,4,5,6),
              win_limit int default 3,
              invite_code text unique,          -- random, 10+ chars
              join_approval boolean default false,
              created_at

players       id uuid pk, group_id -> groups, name text,
              user_id uuid null -> profiles,    -- null = guest
              role text  ('admin' | 'member'),  -- guests are 'member' with no user
              removed_at timestamptz null,
              created_at
              unique (group_id, lower(name)) where removed_at is null
              unique (group_id, user_id)

sessions      id uuid pk, group_id -> groups,
              mode text ('fair' | 'winner' | 'round_robin'), size int (1 | 2),
              present uuid[], skipped uuid[] default '{}',
              started_at, ended_at null
              unique (group_id) where ended_at is null

matches       id uuid pk, group_id -> groups, session_id null -> sessions,
              side_a uuid[], side_b uuid[], goals_a int, goals_b int,
              half_length int, club_a text, club_b text,
              penalty_winner text null ('a' | 'b'),
              played_at, created_by uuid null -> profiles, updated_at

join_requests id uuid pk, group_id, user_id, claim_player_id null, created_at
              -- only used when join_approval is on
```

- Migrations live in `supabase/migrations/` as plain SQL, applied with the Supabase CLI.
- A removed player keeps their matches. They are hidden from lists and cannot be picked.
- Nothing in these tables is football-only except `half_length` and the club fields.

## 6. Design direction

Reference: [motionsites.ai](https://motionsites.ai/). It is a gallery of templates, so the reference is the site's own look, read from the live page on 21 December 2026:

| Element | What the reference does | How GameNight uses it |
|---|---|---|
| Ground | Near-black `#121212`, text `#f5f5f5`, secondary text white at about 72% | Same base. Replace the dark green ground. |
| Headline | Weight 900, uppercase, tight tracking (about -0.03em), one word in italic and one with a soft colour glow | Landing hero, "Up next" names, season champion. Not for body text or tables. |
| Primary button | Full pill, light vertical gradient (pale blue to white), dark text, arrow | One per screen. Use a lime-to-white gradient so it stays GameNight's. |
| Filters | Pill-shaped segmented control on a dark track | Group tabs, 1v1 / 2v2, Rating / Goal Points. Replaces the `<select>` menus. |
| Cards | Media in a 20 px radius, inside a 28 px radius, no visible border, label and small tag underneath | Group cards on My groups, match cards, the "Up next" card. |
| Small labels | Tiny uppercase tag in an outlined pill ("FRESH DROPS EVERYDAY") | "LIVE NOW", "UNCONFIRMED", streak and badge chips. |
| Motion | Video thumbnails that play in the grid | See below. |

Accents: lime `#b6f23a` for the one primary action and live state, gold `#f7c948` for first place and titles, `#ff7a6b` for errors. Check every text and background pair for 4.5:1 contrast.

Type: Geist is already loaded; use it at weight 900 for display. Add a second face only if Geist's heaviest weight looks weak in uppercase italic.

Motion, kept short and purposeful:

- Landing page only: one looping animated background behind the hero. No video file larger than about 1 MB; an animated CSS or canvas background is fine.
- The "Up next" card slides in when the suggestion changes.
- Rating numbers count to their new value after a result is saved; rows in the table move to their new position.
- Queue rows reorder with a short slide.
- Tab changes cross-fade.
- Everything stops under `prefers-reduced-motion`.

The app is used on a phone on a couch: every screen is designed at 390 px first, touch targets are at least 44 px, and no action needs a hover. Remove the emoji trophy; use an icon. The four game thumbnails in `frontend/public/games/` stay.

Screens and their order are in [flow-sketch.html](flow-sketch.html). It is a wireframe: follow its content and flow, not its look.

## 7. Phases

Each phase ends with the checks in section 3 passing. Do them in order; each one leaves the app working.

### Phase 0: preflight

- `npm install` in both folders, run the backend tests, build the frontend. Record anything already failing.
- Read the Next.js docs named in section 3.
- Confirm which items of section 1 were supplied.

### Phase 1: database and store

- Write the migration for section 5 and apply it.
- Define the store interface; write the in-memory and Supabase versions; delete `store.ts` and the JSON file handling.
- Move the shared types. Change `Mode` to include `round_robin`.
- Update PLAN.md's line on stored rating changes (section 4).

Done when: all existing tests pass on the in-memory store, and creating a group through the API puts rows in Supabase.

### Phase 2: sign-in

- Frontend: Supabase client, "Continue with Google", a callback route, sign out. Keep the page the user came from through sign-in, so `/join/<code>` works later.
- First sign-in creates a profile and asks for a username; check it is unique.
- Backend: middleware that checks the token and puts the user id on the request. Every route except the invite preview and health check requires it.
- `api.ts` sends the token and sends the user to sign-in on a 401.

Done when: a signed-out request to `GET /groups` returns 401, and a signed-in user sees the home screen.

### Phase 3: groups, players, roles

- `GET /groups` returns only the caller's groups, each with the caller's rank and whether a session is live.
- Creating a group makes the caller an admin player, with their username as the name.
- One permission helper used by every route: `visitor`, `member`, `admin`. Write the table from PLAN.md's "Roles" as tests.
- Players: add guest, rename, remove (soft), make admin. If the last admin leaves, the longest-standing member with an account becomes admin.
- Group settings: rename, default half length, win limit, join approval, delete group.
- Frontend: My groups cards, a Settings tab shown to admins only, and controls hidden from people who may not use them. With one group, open it directly.

Done when: a member who is not an admin gets 403 from every admin route, and the tests for the role table pass.

### Phase 4: invite link and QR code

- `GET /invites/:code` is public and returns the group name and member count only.
- `POST /invites/:code/join` with an optional guest id to claim. Rules from PLAN.md: already a member opens the group; first claim wins; a removed player is refused; with join approval on, a request is created for an admin.
- `POST /groups/:id/invite/reset` for admins.
- Frontend: `/join/[code]` preview, sign-in, "Are you one of these players?", then the group. An Invite screen with copy link, share (Web Share where supported), full-screen QR and save QR image. Generate the QR code in the browser.
- "Scan a QR code" on My groups: build it only if the browser's built-in barcode reader is available; otherwise leave the button out. Phone cameras already open the link.
- Server-rendered title and description on `/join/[code]`, so the link shows a preview in WhatsApp.

Done when: a second Google account can open the link signed out, sign in, claim a guest and see that guest's match history as their own.

### Phase 5: matches

- Edit a match (`PATCH`), with the same checks as create. Admins edit or delete any match; a member may enter a result only for a match they played in.
- Half length defaults to the group setting. Add the penalty winner note.
- Reject a match that includes a removed player or one player on both sides.
- Frontend: edit from the Matches tab; a confirm step before delete that is not the browser's `confirm()`.

Done when: editing a score changes both tables, and tests cover each rejection.

### Phase 6: tables and history

- Keep the two tables. Replace the select menus with segmented controls.
- Show the rating change of each match in history.
- Players with fewer than 3 matches stay listed under the ranked players, as now.
- A player page: record, both ratings, head-to-head against the viewer, recent matches.

### Phase 7: sessions and the turn queue

- Only admins start, change and end a session. Signed-in members may mark themselves present.
- Add round robin: every pair of present players once, then the session suggests ending.
- Win limit comes from the group setting. In 2v2 winner stays on, the winning pair stays together (already in `queue.ts`; add a test).
- Skip: adds the skipped players to `sessions.skipped`, and the next suggestion leaves them out once. Saving a match clears it.
- Reasons: every suggestion states its reason in PLAN.md's style ("Bilal is next: he has waited longest").
- Live updates as in section 4. A second phone on the Tonight tab updates within about a second of a saved result.
- When no session is running, Tonight shows the last session's results.

Done when: the queue tests cover fair rotation, winner stays on with the limit, round robin, skip, a player arriving and a player leaving, for 1v1 and 2v2.

### Phase 8: seasons, streaks, badges (only if in scope, section 1 item 6)

- Season is the calendar month of `played_at`. Tables take a season; "all time" is every match.
- `streaks.ts` and `badges.ts` as pure functions over match history, with tests for every rule in PLAN.md's "Streaks" and "Badges".
- Show up to two badges in the table, all of them on the player page, and streaks of 3 or more by the name.
- Group setting "banter badges" for Wooden Spoon.

### Phase 9: design pass

- Apply section 6 across every screen. Do this after the screens exist, not before.
- Landing page for signed-out visitors: hero, what it does in three short points, "Continue with Google".
- Web app manifest and icons so it can be added to a phone's home screen.
- Empty, loading and error states for every screen.

### Phase 10: deploy

- Environment variables, section 9. Set the production URL in Supabase's redirect list and in the API's CORS setting.
- Update `README.md`: setup, environment variables, how to run migrations, and remove the "Current limits" notes that no longer apply.

Not in this build: result card images, session recap, public group pages, confirmation and disputes, "Ready to play", global play, photo entry. They are PLAN.md steps 9 to 13.

## 8. Acceptance: the flows to click through

Run these in a browser at 390 px against a local API with real Supabase keys. Use two browser profiles for two users.

1. **First game night.** Sign in, create "Hostel 4B", add five guests, start a winner-stays-on session with five present, save three results. The suggestion changes each time and the tables match a hand calculation of the first result (1000 v 1000, 5-2, 4 minute halves gives 1024 and 976, Goal Points 8 and 2).
2. **Join by link.** As user two, open the invite link signed out, sign in, claim a guest. The group opens and the history is theirs.
3. **Two phones.** With both users on Tonight, user one saves a result. User two's screen updates without a reload.
4. **Permissions.** User two (a member) cannot see Settings, cannot delete user one's match, and the API refuses the same calls made by hand.
5. **Edit and delete.** Change a score; both tables and the history change. Delete it; they change back.
6. **2v2.** Switch to 2v2 with four present; the split is the one with the smallest rating gap.
7. **Leave and arrive.** Untick a player mid-session and tick a new one; the queue adjusts.
8. **Reset the link.** The old link shows "no longer works"; the new one works.

Report honestly: list each flow as passed, failed or not run, and say what could not be checked.

## 9. Environment variables

| Where | Name | Value |
|---|---|---|
| frontend | `NEXT_PUBLIC_API_URL` | API URL |
| frontend | `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| frontend | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| backend | `FRONTEND_URL` | Frontend URL, no trailing slash |
| backend | `SUPABASE_URL` | Supabase project URL |
| backend | `SUPABASE_SECRET_KEY` | Supabase secret key. Server only. |

Add a `.env.example` to each folder with the names and no values.

## 10. Risks to watch

- **Two Vercel projects and one shared types file** may not build if a project's root directory hides the shared folder. Check in phase 1.
- **Cold starts.** The API recalculates tables on every read. Fine for a group's season; if a group passes a few thousand matches, cache per group and clear on write.
- **Supabase free tier pauses idle projects.** Confirm the current rule before relying on it for a launch.
- **Vercel Hobby is non-commercial.** Unchanged from PLAN.md.
- **`data.json` on the deployed prototype is lost on every cold start.** Any group created there before this build will not carry over.
