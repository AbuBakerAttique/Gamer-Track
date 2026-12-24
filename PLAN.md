# GameNight: Game Plan

A web app that runs a game night for a group of friends: it says whose turn it is, records the matches, and keeps the rankings. The name is GameNight (domain and trademark not checked).

The first version has one goal: **one person with one phone can run a whole game night, and nobody else has to sign up.**

## Version 1 scope

Sign in, groups, guest players, invite link and QR, match entry, rating and goal points tables, and the turn queue (build steps 1 to 7). Everything else comes after a real group has used these.

## Who it is for

- **Main user:** a group of 4 to 10 friends playing EA FC on one console in one room (hostel, flat, office, gaming lounge).
- **Second user, later:** friends playing online from separate homes.

Other apps already record results and show a table for free (Couch Champions, FutBoxd, KickRank). None of them we found says who plays next. That is what we build first.

## Accounts

- Sign in with Google. No passwords, no verification or reset emails in v1.
- Only the person who creates a group needs an account.
- Everyone else can be a **guest**: a name the leader types in. A guest has a rating and a full match history.
- A guest can sign in later and **claim** their profile. Their history moves to the account.
- Each account has a unique public username. Email addresses are never shown to other users.

## Groups

- Create a group. Its creator is the first admin. "Leader" elsewhere in this plan means an admin.
- A group can have more than one admin, so a night can run without the creator.
- One user can belong to many groups.
- If the only admin leaves, the longest-standing member becomes admin.

### Roles

| Role | Can do |
|---|---|
| Visitor (no account) | See a public group page, a shared result card and the invite preview |
| Guest (a name only) | Be picked for matches, have a rating and history. Cannot act in the app. |
| Member | See their groups and everything in them, mark themselves present, enter a result for their own match, confirm or dispute, leave the group, edit their profile, delete their account |
| Admin | Everything a member can, plus: add, rename, merge and remove players; share and reset the invite link; start and end sessions; choose the turn rule; override the queue; edit or delete any match; settle disputes; rename the group; switch the public page; make another admin; delete the group |

### Invite link

- People join by **invite link or QR code**. No friend requests. Inviting by username can be added later.
- The link is `/join/<random code>`. An admin can reset it, which stops the old link working.
- The QR code holds the same link, so every rule below applies to both. Resetting the link also replaces the QR code.
- **Full-screen QR:** the admin holds up their phone, or puts it on the TV, and everyone in the room scans it with their camera.
- **Save QR image:** to print for a lounge wall or post in a group chat.
- **Scan a QR code:** a button on My groups that opens the camera, for phones whose camera app does not read QR codes.
- Someone who is not signed in sees a preview (group name, member count) and "Join with Google". After signing in they come back to the same link.
- They are asked "Are you one of these players?" and pick their guest name, or join as a new player.
- Already a member: the link just opens the group.
- A removed player cannot rejoin by link until an admin allows it.
- Two people claim the same guest: the first claim wins and an admin can undo it.
- Optional setting: an admin approves each join.

### Inside a group

After signing in, the home screen is **My groups**: one card per group with its name, your rank and a "Live now" badge when a session is running. With only one group, the app opens it directly.

A group has four tabs, and a fifth for admins:

- **Tonight:** the live session, who plays next and the queue. Shows the last recap when nothing is running.
- **Table:** season ratings for 1v1 and 2v2, and past seasons.
- **Matches:** full history, plus results waiting for you to confirm or dispute.
- **Players:** everyone in the group. Tap a player for their stats and your head-to-head against them.
- **Settings** (admins): players, invite link, admins, public page.

## Sessions and the turn queue

A **session** is one game night. The leader starts it and ends it. "Today" always means the current session, so playing past midnight is not a problem.

- The leader ticks who is present. Players with accounts can also mark themselves present.
- The group picks a rotation mode for the session:
  - **Winner stays on:** the winner keeps playing, the loser goes to the back of the queue. A winner sits out after 3 wins in a row (the number can be changed).
  - **Fair rotation:** fewest matches this session, then longest wait, then an opponent they have not just played, then opponents close in rating.
  - **Round robin:** everyone present plays everyone once.
  - **Random:** the next match is drawn at random from the players present (1v1 or 2v2), never the same match twice in a row while others could play.
- Winner stays on in 2v2: the winning pair stays together and the losing pair goes to the back of the queue. The same win limit applies to the pair.
- 2v2: the app picks the split with the smallest gap between the two teams' ratings.
- The suggestion always shows its reason, for example "Bilal is next: he has waited longest."
- The suggestion can be accepted, skipped or changed by hand.

## Matches

- Football (EA FC / FIFA) first, 1v1 and 2v2.
- A match records players, the club each side used, goals, and half length (3, 4, 5 or 6 minutes).
- Entered from the suggested match, so players are already filled in. Target: under ten seconds.
- A match counts **at once**. It shows as unconfirmed until an opponent confirms, and confirms itself after 24 hours.
- Any player in the match can dispute it. A disputed match is taken out of the ratings until the leader settles it.
- The leader can edit or delete any match. Ratings are recalculated.
- A match level at full time is a draw. A penalty winner can be noted but does not change the rating.
- Results are entered by hand. EA and PlayStation have no public API we can use.

### Photo entry (later, not in v1)

This is paid per use, so it waits until we decide to spend on it.

The player photographs the full-time screen. An AI vision model fills in the clubs, the score and any stats shown. The player checks the result and saves. Nothing is saved without that check. Each group has a daily limit on photo reads, because this is the one paid service in the stack.

## Rankings

The main table is a **rating**, not a points total. A points total ranks whoever plays most, and one point per goal lets a 6-5 loser beat a 1-0 winner.

- Everyone starts at 1000.
- Elo rating, K = 32. Beating a stronger player earns more than beating a weaker one.
- Bigger wins count slightly more: x1 for a one-goal win, x1.25 for two, x1.5 for three or more. The margin uses adjusted goals (below).
- 2v2: each team's rating is the average of its two players. Both teammates gain or lose the same amount.
- 1v1 and 2v2 have separate ratings and separate tables.
- A player appears in the table after 3 matches.

The table also shows played, won, drawn, lost, goals for, goals against and goal difference.

### Goal Points table

A second table next to the rating, for bragging. It does not affect ratings or the turn queue.

- Points per match = win 3, draw 1, loss 0, plus 1 per adjusted goal
- A draw that goes to penalties: the shootout winner gets 1 extra point (owner, 22 December 2026). Shootout goals are not counted, and ratings treat the match as a draw
- Ordered by total points, then goal difference, then wins
- Separate for 1v1 and 2v2, and reset each season

### Seasons

- A season lasts one calendar month. Ratings start again at 1000 each season.
- Past seasons and their champions are kept.
- An all-time table is shown next to the season table.

### Different half lengths

- Each group has a default half length (starting at 4 minutes), changeable per match.
- Adjusted goals = goals x 4 / half length, shown to one decimal. Example: 3 goals with 6 minute halves counts as 2.
- Adjusted goals are used for goal difference and for the win margin. Goals in extra time are not counted.
- The score shown in match history is always the real score.

## Streaks

Streaks are worked out from match history, so they cost little to build.

- **Win streak:** wins in a row. A draw or a loss ends it.
- **Unbeaten streak:** matches in a row without a loss.
- **Weekly streak:** weeks in a row in which the player, or the group, played at least one match. Weekly, not daily, because most groups meet once or twice a week.
- 1v1 and 2v2 streaks are counted separately, like the ratings.
- A streak of 3 or more shows next to the player's name in the table, the queue and on result cards.
- **Streak ender:** the result card calls it out when someone ends a streak of 5 or more.
- Each profile keeps the player's best streak of each kind. Each season records the longest.
- Streaks give no rating points. They are for bragging, and the rating already rewards winning.
- An edited or deleted match recalculates streaks, like ratings.

## Badges

The system gives badges by itself, inside each group, after every match. Nobody awards them by hand, not even an admin.

**Titles** have one holder at a time and change hands during the season:

| Title | Who holds it |
|---|---|
| Champion | Top of the season table |
| On Fire | Longest current win streak, 3 or more |
| Golden Boot | Most adjusted goals per match this season |
| Brick Wall | Fewest adjusted goals conceded per match this season |
| Giant Killer | Beat the opponent with the biggest rating lead this season |
| Grinder | Most matches this season |
| Best Duo | The 2v2 pair with the best record this season |
| Wooden Spoon | Bottom of the season table. Off unless the group turns on "banter badges". |

Golden Boot, Brick Wall and Best Duo need at least 5 matches, so one lucky game cannot win them.

**Earned badges** are kept for good and shown on the profile:

- First Win
- 10, 50 and 100 matches played
- 5 and 10 wins in a row
- Streak Ender: ended someone's streak of 5 or more
- Perfect Night: won every match in a session, with at least 3 played
- 10 clean sheets
- Season Champion, with the month and year

Rules:

- 1v1 and 2v2 titles are separate, like the ratings.
- Guests earn badges too and keep them when they claim their profile.
- An edited or deleted match recalculates badges, like ratings and streaks.
- The table shows up to two badges next to a name. The profile shows all of them.
- A new badge, or a title changing hands, is called out on the result card and in the session recap.
- Badges give no rating points.

## Sharing

- **Result card:** an image of the final score and rating changes, made to paste into the group chat. It carries the group link.
- **Session recap:** results, table movement and streaks for the night, as one card.
- **Public page:** groups that opt in appear on the home page with their table. Only usernames and results are shown. Every member with an account must agree before a group goes public. Guests cannot agree, so their names are hidden on the public page.

## User flows

A rough wireframe of flows 1, 2 and 2b is in [docs/flow-sketch.html](docs/flow-sketch.html). Download it and open it in a browser.

### 1. First game night

1. Ali opens the site on his phone and signs in with Google.
2. He creates a group, "Hostel 4B", and types six names as guests.
3. He starts a session, ticks the five who are here, and picks winner stays on.
4. The app shows "Ali v Hamza" and who is waiting next.
5. They play. Ali taps the match, enters 3-1 and the two clubs, and saves.
6. The table updates. The app shows "Ali v Bilal" next.
7. At the end Ali ends the session and pastes the recap card into the WhatsApp group.

Nobody except Ali created an account.

### 2. A friend joins properly

1. Ali opens the group, taps Invite, and shares the link in the group chat.
2. Hamza taps the link. He is not signed in, so he sees the group preview and "Join with Google".
3. He signs in and comes back to the same link.
4. He sees "Are you one of these players?" and picks "Hamza". His guest history is now his.
5. He lands in the group. From now on he can mark himself present and confirm his own matches.

### 2b. Opening a group later

1. Hamza opens the app and signs in.
2. He sees My groups: "Hostel 4B", his rank, and "Live now".
3. He taps it and lands on Tonight, where he sees who is playing and where he is in the queue.
4. He checks Table for his rating, Matches for a result waiting for him, and Players for his record against Ali.

### 3. A 2v2 round

1. Four or more players are present and the leader switches the session to 2v2.
2. The app suggests the most even split and shows the rating gap.
3. The leader accepts or swaps a player.
4. After the match, both winners gain the same rating and both losers lose the same.

### 4. A wrong result

1. Bilal sees a match recorded as 4-1 that ended 2-1.
2. He taps "Dispute" and writes the right score.
3. The match leaves the ratings and the leader gets a notice.
4. The leader edits the score. Ratings are recalculated.

### 5. Someone arrives or leaves mid-session

1. Usman arrives. The leader ticks him present.
2. He enters the queue at the back, or next up in fair rotation because he has played least.
3. Hamza leaves. The leader unticks him and the queue closes up.

### 6. Photo entry

1. At full time the player taps "Scan result" and photographs the TV.
2. The form fills in with clubs, score and stats.
3. The player fixes anything wrong and saves.

### 7. Playing online from home (later)

1. A player taps "Ready to play", which lasts 3 hours or until switched off.
2. Others in the group see who is ready and get a suggested opponent.
3. One player enters the result. The opponent gets a notice and confirms.

### 8. End of the month

1. The season closes and the champion is recorded.
2. Each player gets a season card: rating, record, best win, biggest rival.
3. Ratings reset and the new season starts.

## Stack (free tiers)

| Part | Choice |
|---|---|
| App | Next.js with TypeScript, mobile-first, installable as a PWA |
| Styling | Tailwind CSS |
| Hosting | Vercel Hobby (non-commercial use only) |
| Rules | Postgres functions and row-level security in Supabase (`supabase/migrations/`). No separate API server. |
| Data and sign-in | Supabase: Postgres database, Google sign-in, realtime updates, file storage. The app talks to it directly with the Supabase SDK. |
| Result cards | Images generated on the server |
| Photo entry | An AI vision model through its API (paid per use) |

- Next.js, not a Vite single-page app: invite links and result cards need server-rendered previews for WhatsApp, and public pages must load without signing in.
- Row-level security is on for every table. Members can read only their own groups.
- The browser reads its groups directly and never writes a table: every change is a database function that checks who may make it.
- Ratings, tables, streaks and badges are not stored. They are worked out from match history each time, so editing or deleting a match recalculates them.
- The session screen updates live through Supabase realtime. No polling.
- No email service is needed in v1. Add one, with our own domain, if we add email and password login.
- Supabase pauses free projects after a period without use. Check this and the other free-tier limits before launch.
- Secrets (Supabase service key, Google client secret, AI API key) go in `.env.local` and Vercel settings, never in git.
- Keep the data model free of football-only assumptions so other games can be added.
- Vercel Hobby does not allow commercial use. Move to a paid plan before any ads, paid features or lounge customers.

## Build order

Version 1:

1. Project setup and first deploy
2. Supabase project, Google sign-in, row-level security
3. Groups, guest players, My groups and the group tabs
4. Invite link and QR: preview, sign in, claim a guest name, join
5. Match entry, with edit and delete
6. Rating table, Goal Points table and match history
7. Sessions, present list, turn queue and 2v2 pairing

After version 1:

8. Seasons, streaks and badges
9. Result card, session recap and public page
10. Confirmation, disputes, more than one admin, merging players
11. "Ready to play" for online groups
12. Global: profiles, challenges and the global table (see below)
13. Photo entry

Before step 2, run one real game night with the queue rules on paper and note where people argue.

## Global (phase 2)

Players find opponents outside their own group, anywhere in the world, and play online on PS5. Build this only after groups come back week after week.

- **Public profile** (opt in): username, country, global rating, record. The PSN ID is optional (owner, 22 December 2026): only needed to send or accept a challenge.
- **Global table**, with a filter by country.
- **Challenge request:** send one to any public player. If they accept, each sees the other's PSN ID and they arrange the match on PlayStation.
- **Global rating is separate from group ratings.** It counts challenge matches that both players confirm, and (owner's change, 22 December 2026) group 1v1 games between two players who both have a public profile, once they are confirmed (by the opponent, or 24 hours after) and not disputed. A group game never leaves the group unless both players opted in; hiding your profile takes your group games out again. A challenge still counts for the opponent after a player hides their profile, but that player is shown only under an alias that cannot be traced to their account. Guests and 2v2 games never count. At most 3 results per pair per month count, challenges and group games together, so results invented inside a group cannot inflate a rating much.
- A new global rating is marked provisional for the first 10 matches.
- **Share cards:** a player card and a rank card sized for Instagram stories and WhatsApp status.
- **Block and report** on every profile and request, from the first day.
- **Chat:** start without it. Players already have PSN messages once they exchange IDs. In-app chat with strangers needs moderation, reporting and an age policy, so add it only if challenges are being used.

## Later ideas

- **TV display:** a full-screen page showing who is on, who is next and the table
- **Handicap mode:** the app suggests a weaker club for the stronger player
- **Random club draw** and records by club
- **Stakes:** "loser buys chai", with a running tab per group
- **Tournament night:** knockout or league for one evening
- **AI extras:** rivalry write-ups, plain-language questions about the stats, typing a result as a sentence, flagging odd results for the leader
- **WhatsApp bot** that takes results and answers "who's next?"
- **Gaming lounges:** a public queue and house leaderboard for a venue
- **Card games, next steps:** turn queue, badges, share cards and confirm/dispute for card games (first version, 23 December 2026: games per group, finishing-order results, one rating table per game)
- **Other games**, and leaderboards between groups
- Photo entry, inviting by username
- Push notifications for "your turn" (first version, 23 December 2026: install as an app, and push for friend requests, challenges, challenge scores to confirm, and disputes and join requests for admins)

## Open decisions

- Is the main user really a same-room group? The plan assumes yes.
- Which rotation rule do our own groups use today?
- Is this for our own friends or a product meant to grow?
- Is a small paid cost for photo entry acceptable?
- Can minors use it? This matters most once strangers can contact each other.
- How do we stop two friends faking challenge matches to climb the global table?
- In-app chat or PSN messages only?

## Working together

- One branch per feature, merged into `main` through a pull request
- Pull `main` before starting new work
