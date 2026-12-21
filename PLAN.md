# BaariBoard: Game Plan

A web app that runs a game night for a group of friends: it says whose turn it is, records the matches, and keeps the rankings. "BaariBoard" is a working name (domain and trademark not checked).

The first version has one goal: **one person with one phone can run a whole game night, and nobody else has to sign up.**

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

- Create a group. Its creator is the leader.
- People join by **invite link or QR code**. No username search, no friend requests.
- One user can belong to many groups.
- The leader can add and remove players, rename the group, edit or delete any match, hand over leadership, and turn the public page on or off.
- A member can leave a group and can delete their account.

## Sessions and the turn queue

A **session** is one game night. The leader starts it and ends it. "Today" always means the current session, so playing past midnight is not a problem.

- The leader ticks who is present. Players with accounts can also mark themselves present.
- The group picks a rotation mode for the session:
  - **Winner stays on:** the winner keeps playing, the loser goes to the back of the queue. A winner sits out after 3 wins in a row (the number can be changed).
  - **Fair rotation:** fewest matches this session, then longest wait, then an opponent they have not just played, then opponents close in rating.
  - **Round robin:** everyone present plays everyone once.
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
- Results are entered by hand or by photo. EA and PlayStation have no public API we can use.

### Photo entry (after v1)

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

### Seasons

- A season lasts one calendar month. Ratings start again at 1000 each season.
- Past seasons and their champions are kept.
- An all-time table is shown next to the season table.

### Different half lengths

- Each group has a default half length (starting at 4 minutes), changeable per match.
- Adjusted goals = goals x 4 / half length, shown to one decimal. Example: 3 goals with 6 minute halves counts as 2.
- Adjusted goals are used for goal difference and for the win margin. Goals in extra time are not counted.
- The score shown in match history is always the real score.

## Sharing

- **Result card:** an image of the final score and rating changes, made to paste into the group chat. It carries the group link.
- **Session recap:** results, table movement and streaks for the night, as one card.
- **Public page:** groups that opt in appear on the home page with their table. Only usernames and results are shown. Every member must agree before a group goes public.

## User flows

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

1. Hamza taps the group link from the recap card.
2. He signs in with Google and sees "Are you one of these players?"
3. He picks "Hamza". His guest history is now his.
4. From now on he can mark himself present and confirm his own matches.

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
| Database | Neon Postgres, added through the Vercel Marketplace |
| Database access | Drizzle ORM |
| Login | Better Auth with Google sign-in and its username plugin |
| Result cards | Images generated on the server |
| Photo entry | An AI vision model through its API (paid per use) |

- No email service is needed in v1. Add one, with our own domain, if we add email and password login.
- The session screen refreshes about every 30 seconds, and only while the page is visible.
- Secrets (database URL, auth secret, Google client secret, AI API key) go in `.env.local` and Vercel settings, never in git.
- Keep the data model free of football-only assumptions so other games can be added.
- Vercel Hobby does not allow commercial use. Move to a paid plan before any ads, paid features or lounge customers.

## Build order

1. Project setup and first deploy
2. Google sign-in for the group creator
3. Groups, guest players and invite link
4. Match entry, with edit and delete
5. Rating table, match history and seasons
6. Sessions, present list, turn queue and 2v2 pairing
7. Result card, session recap and public page
8. Photo entry
9. Claiming a guest profile, confirmation and disputes
10. "Ready to play" for online groups

Before step 2, run one real game night with the queue rules on paper and note where people argue.

## Later ideas

- **TV display:** a full-screen page showing who is on, who is next and the table
- **Handicap mode:** the app suggests a weaker club for the stronger player
- **Random club draw** and records by club
- **Stakes:** "loser buys chai", with a running tab per group
- **Tournament night:** knockout or league for one evening
- **Awards:** biggest upset, longest streak, giant-killer
- **AI extras:** rivalry write-ups, plain-language questions about the stats, typing a result as a sentence, flagging odd results for the leader
- **WhatsApp bot** that takes results and answers "who's next?"
- **Gaming lounges:** a public queue and house leaderboard for a venue
- **Other games**, and leaderboards between groups
- Email and password login, push notifications for "your turn"

## Open decisions

- Is the main user really a same-room group? The plan assumes yes.
- Which rotation rule do our own groups use today?
- Is this for our own friends or a product meant to grow?
- Is a small paid cost for photo entry acceptable?
- Can minors use it?

## Working together

- One branch per feature, merged into `main` through a pull request
- Pull `main` before starting new work
