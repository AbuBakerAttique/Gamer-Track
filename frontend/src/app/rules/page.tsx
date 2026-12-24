import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCard } from "@/components/badge-card";
import { Screen, TopBar } from "@/components/ui";
import { BADGES, TITLES } from "@/lib/game/badge-info";

export const metadata: Metadata = { title: "How points work", description: "How GameNight counts points, ratings, seasons, streaks and badges." };

// Keep in step with lib/game/rankings.ts, global.ts and confirm.ts (and PLAN.md "Rankings").

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="card flex scroll-mt-4 flex-col gap-3 p-5">
      <h2 className="text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

/** A small worked-example table: one row per case. */
function Examples({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto rounded-2xl bg-raised">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            {head.map((h, i) => (
              <th key={h} className={`px-2 py-2 font-semibold sm:px-3 ${i ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.join()} className="border-t border-foreground/5">
              {r.map((c, i) => (
                <td key={i} className={`px-2 py-2 sm:px-3 ${i ? "text-right font-semibold tabular-nums" : ""}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const P = ({ children }: { children: React.ReactNode }) => <p className="text-sm leading-relaxed text-muted">{children}</p>;

export default function Rules() {
  return (
    <Screen wide>
      <TopBar back="/?all=1" title="How points work" />
      <h1 className="display text-4xl">How points work</h1>
      <p className="-mt-3 text-muted">Every group has two tables: Rating and Goal Points. Here is how both are counted, with examples.</p>

      <nav className="flex flex-wrap gap-2" aria-label="On this page">
        {[
          ["points", "Goal Points"],
          ["rating", "Rating"],
          ["halves", "Half lengths"],
          ["table", "Getting a place"],
          ["seasons", "Seasons"],
          ["confirm", "Confirming scores"],
          ["streaks", "Streaks and badges"],
          ["badges", "Every badge"],
          ["global", "Global table"],
        ].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="tag min-h-9 px-3">
            {label}
          </a>
        ))}
      </nav>

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Section id="points" title="Goal Points">
          <P>
            Every match gives you points: <b className="text-foreground">win 3, draw 1, loss 0</b>, plus <b className="text-foreground">1 point for every goal you score</b>. So
            even in a loss, your goals still count.
          </P>
          <Examples
            head={["Your result", "Result", "Goals", "Points"]}
            rows={[
              ["Win 3-1", 3, 3, 6],
              ["Win 1-0", 3, 1, 4],
              ["Draw 2-2", 1, 2, 3],
              ["Draw 2-2, won on penalties", 2, 2, 4],
              ["Lose 2-4", 0, 2, 2],
              ["Lose 0-3", 0, 0, 0],
            ]}
          />
          <P>The Goal Points table is ordered by points, then goal difference, then wins. Switch to it with &ldquo;Goal Points&rdquo; on the Table tab.</P>
        </Section>

        <Section id="rating" title="Rating (the main table)">
          <P>
            Everyone starts at <b className="text-foreground">1000</b>. Win and you take rating from your opponent; lose and you give some away. How much depends on two
            things:
          </P>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted">
            <li>
              <b className="text-foreground">Who you beat.</b> Beating a stronger player earns more than beating a weaker one. Losing to a stronger player costs less.
            </li>
            <li>
              <b className="text-foreground">By how much.</b> Win by 2 goals: 1.25 times the points. Win by 3 or more: 1.5 times.
            </li>
          </ul>
          <Examples
            head={["Match", "Change"]}
            rows={[
              ["Beat an equal player 1-0", "+16"],
              ["Beat an equal player 2-0", "+20"],
              ["Beat an equal player 4-1", "+24"],
              ["Draw with an equal player", "0"],
              ["Beat a player 200 above you, 1-0", "+24"],
              ["Lose to a player 200 above you, 0-1", "−8"],
            ]}
          />
          <P>
            Why a rating and not just points? A points total ranks whoever plays most. The rating rewards beating good players, so playing more does not
            buy you the top spot.
          </P>
          <P>
            <b className="text-foreground">2v2:</b> a team&apos;s rating is the average of its two players, and both teammates gain or lose the same amount. 1v1 and 2v2
            have separate ratings and tables.
          </P>
        </Section>

        <Section id="halves" title="⏱️ Different half lengths">
          <P>
            Longer halves mean more time to score, so goals are scaled to <b className="text-foreground">4-minute halves</b> for points, goal difference and the win
            margin. Match history always shows the real score.
          </P>
          <Examples
            head={["Half length", "3 real goals count as"]}
            rows={[
              ["3 minutes", "4"],
              ["4 minutes", "3"],
              ["5 minutes", "2.4"],
              ["6 minutes", "2"],
            ]}
          />
          <P>Level at full time and it goes to penalties? It stays a draw, and the shootout winner gets 1 extra point: 2 instead of 1. Shootout goals do not count as goals, and ratings treat the match as a draw. Shootout wins also count towards the Penalty Hero badge.</P>
        </Section>

        <Section id="table" title="Getting a place in the table">
          <P>
            You get a place after <b className="text-foreground">3 matches</b>. Before that you are listed with a &ldquo;–&rdquo; and your matches already count.
          </P>
        </Section>

        <Section id="seasons" title="Seasons">
          <P>
            A season is one calendar month. On the 1st, everyone&apos;s rating goes back to <b className="text-foreground">1000</b> and Goal Points to 0. The month&apos;s
            winner gets a Season Champion badge, kept for good. Past months and an All time table stay on the Table tab.
          </P>
        </Section>

        <Section id="confirm" title="Confirming scores">
          <P>
            A match counts as soon as it is saved. Someone on the other side confirms it, or it confirms itself <b className="text-foreground">24 hours</b> later. If a
            score is wrong, any player in the match can dispute it within <b className="text-foreground">7 days</b>: the match is left out until a group admin settles it. After that, ask an admin to fix it.
          </P>
        </Section>

        <Section id="streaks" title="Streaks, badges and titles">
          <P>
            These are for bragging and give <b className="text-foreground">no rating points</b>. Streaks: wins in a row, matches unbeaten, and weeks in a row with a match.
            Badges are earned once and kept for good; titles (like Champion or Top Scorer) go to one player at a time and can change hands. See them all in a
            group&apos;s Badges tab, or in the full list <a href="#badges" className="text-accent underline">below</a>.
          </P>
        </Section>

        <Section id="cards" title="Other games (Ludo, UNO…)">
          <P>
            An admin picks the group&apos;s other games from the list in Settings (Ludo, Carrom, UNO, Teen Patti, Tekken…) or types any name. Each game has <b className="text-foreground">its own rating table</b>, starting at 1000 every month,
            and only the finishing order is saved, no points.
          </P>
          <P>
            <b className="text-foreground">Everyone for themselves</b> (UNO, Bluff, Rummy...): you are compared with every other player in the game. Finishing ahead of
            someone counts as beating them, and behind them as losing to them. Beating a higher-rated player earns more. A game with many players moves your rating
            about as much as a 1v1, because the points are shared out over your opponents.
          </P>
          <P>
            <b className="text-foreground">2 vs 2</b> (Rung, Spades...): the winning pair gains and the losing pair loses, by the same amount, worked out from the
            pairs&apos; average ratings. Like football, you get a place in the table after 3 games.
          </P>
          <P>Other games have no streaks, badges or share cards yet, and do not count for the global table.</P>
        </Section>

        <Section id="global" title="Global table">
          <P>
            A separate rating for players who turn on their public profile. It counts <b className="text-foreground">1v1 games</b> only: online challenges, and group
            games where both players have a public profile (not guests or 2v2), once confirmed. A game in your group stays private unless you both opt in. Points work the same way as above.
          </P>
          <P>
            Only the first <b className="text-foreground">3 games against the same player each month</b> count, so nobody can farm one friend. A global rating is shown
            with a &ldquo;–&rdquo; until 10 games.
          </P>
          <P>
            A challenge expires if it is not answered, or not played, within <b className="text-foreground">7 days</b>. Once one player enters the score, the other
            confirms it or sends it back; if they do neither, it counts after <b className="text-foreground">48 hours</b>.
          </P>
          <Link href="/global" className="btn self-start">
            Open the global table
          </Link>
        </Section>
      </div>

      <section id="badges" className="flex scroll-mt-4 flex-col gap-4">
        <h2 className="display text-3xl">Every badge</h2>
        <p className="-mt-2 text-sm text-muted">
          {BADGES.length} badges. The app gives them out by itself after every match, in each group, guests included. Once earned, a badge is kept for good. Football
          matches only, 1v1 and 2v2.
        </p>
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {BADGES.map((b) => (
            <BadgeCard key={b.name} {...b} earned />
          ))}
        </ul>
        <h2 id="titles" className="display mt-4 scroll-mt-4 text-3xl">
          Titles
        </h2>
        <p className="-mt-2 text-sm text-muted">
          A title has one holder at a time (1v1 and 2v2 separately) and changes hands during the month. Nobody gives titles out by hand, not even an admin.
        </p>
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {TITLES.map((t) => (
            <BadgeCard key={t.name} {...t} earned />
          ))}
        </ul>
      </section>
    </Screen>
  );
}
