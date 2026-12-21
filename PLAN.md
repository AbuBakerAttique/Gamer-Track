# BaariBoard: Game Plan

A web app where groups of friends record the matches they play, see rankings, and get a suggestion for who should play next. "BaariBoard" is a working name (domain and trademark not checked).

## Accounts

- Sign up with name, unique username, email and password
- Email verification
- Log in, log out, forgot password and reset by email link
- Usernames are public and searchable. Email addresses are never shown to other users.

## Friends and groups

- Search people by username (matches from the first 3 letters)
- Send, accept or decline friend requests
- Create a group. Its creator is the leader.
- The leader invites people by username. They join only after accepting.
- One user can belong to many groups
- Leader can remove members, rename the group and turn the public page on or off

## Matches and rankings

- Football (EA FC / FIFA) first, 1v1 and 2v2
- A match records players, the team each one used, goals and half length (3, 4, 5 or 6 minutes)
- Entered by one player and confirmed by an opponent. Only confirmed matches count.
- PS5 results are entered by hand (we found no official public API for them)

### Points

- Result: win 3, draw 1, loss 0
- Goals: 1 point for each adjusted goal, win or lose
- Match points = result points + adjusted goals
- In 2v2 both teammates get the same points. 1v1 and 2v2 have separate tables.
- A match level at full time counts as a draw. Penalty winner can be noted but gives no extra points.

Example with 4 minute halves, final score 5-2: the winner gets 3 + 5 = 8, the loser gets 0 + 2 = 2.

### Table order

1. Total points
2. Adjusted goal difference
3. Wins

Points per match, played, won, drawn, lost, goals for and goals against are also shown.

### Different half lengths

- Each group has a default half length (starting at 4 minutes), changeable per match
- Win and draw points are the same at any length
- Adjusted goals = goals x 4 / half length, shown to one decimal. Example: 3 goals with 6 minute halves counts as 2.
- The score shown in match history is always the real score

## Who is available

The app cannot see PSN online status, so players say it themselves:

- "Ready to play" button, which expires after 3 hours or when switched off
- The leader can also tick who is present (useful when everyone is in one room)
- The list refreshes about every 30 seconds

## Next match suggestion

Only ready players are considered.

1. Fewest matches played today
2. Then longest wait since their last match
3. Then an opponent they have not just played
4. Then opponents close in the table
5. 2v2: pair a higher ranked with a lower ranked player so sides are even

The suggestion can be skipped or changed.

## Public page

Groups that opt in appear on the home page with their table. Only usernames and results are shown.

## Stack (free tiers)

| Part | Choice |
|---|---|
| App | Next.js with TypeScript |
| Styling | Tailwind CSS |
| Hosting | Vercel Hobby (non-commercial use only) |
| Database | Neon Postgres, added through the Vercel Marketplace |
| Database access | Drizzle ORM |
| Login | Better Auth with its username plugin |
| Email | Nodemailer with a new Gmail account made for the app (app password) |

Gmail is used because it can send to any address without owning a domain. It has a daily sending limit, which is enough for groups of friends. Move to an email service once we have a domain.

Secrets (database URL, auth secret, Gmail app password) go in `.env.local` and Vercel settings, never in git.

## Build order

1. Project setup and first deploy
2. Database and accounts (sign up, verify, log in, reset password)
3. Username search and friend requests
4. Groups and invitations
5. Match entry and confirmation
6. Ranking table
7. Ready to play list
8. Next match suggestion
9. Public page

## Later ideas

Head-to-head records, win streaks and badges, monthly seasons, knockout tournaments, shareable result cards, other games.

## Working together

- One branch per feature, merged into `main` through a pull request
- Pull `main` before starting new work
