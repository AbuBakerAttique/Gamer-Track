import type { Metadata } from "next";
import Link from "next/link";
import { Screen, TopBar } from "@/components/ui";

export const metadata: Metadata = { title: "How points work", description: "How GameNight counts points, ratings, seasons, streaks and badges, and how to play Chain Five." };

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
          ["global", "Global table"],
          ["chain", "Chain Five"],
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
            Everyone starts at <b className="text-foreground">0</b>. Every goal you score is <b className="text-foreground">+1</b>, and every goal you concede is{" "}
            <b className="text-foreground">−1</b>. Both players move by the same amount, whoever they are: it does not matter who is higher in the table.
          </P>
          <Examples
            head={["Match", "You", "Them"]}
            rows={[
              ["Win 1-0", "+1", "−1"],
              ["Win 3-1", "+2", "−2"],
              ["Win 5-0", "+5", "−5"],
              ["Draw 2-2", "0", "0"],
              ["Lose 1-4", "−3", "+3"],
            ]}
          />
          <P>A penalty shootout after a draw does not change the rating: it stays a draw.</P>
          <P>
            <b className="text-foreground">2v2:</b> both teammates gain or lose the same amount: the team&apos;s goals scored minus goals conceded. 1v1 and 2v2
            have separate ratings and tables.
          </P>
        </Section>

        <Section id="halves" title="⏱️ Different half lengths">
          <P>
            Longer halves mean more time to score, so goals are scaled to <b className="text-foreground">4-minute halves</b> for Goal Points and goal difference. The
            rating uses the real score. Match history always shows the real score.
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
            You get a place after <b className="text-foreground">3 matches</b>. Before that you are listed with a &ldquo;–&rdquo;, where your rating puts you, and your matches already count. Everyone is in one list, best first: a new player on 0 sits above anyone who has dropped below 0.
          </P>
        </Section>

        <Section id="seasons" title="Seasons">
          <P>
            A season is one calendar month. On the 1st, everyone&apos;s rating goes back to <b className="text-foreground">0</b> and Goal Points to 0. The month&apos;s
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
            group&apos;s Badges tab, or the full list on the <Link href="/badges" className="text-accent underline">Badges</Link> page.
          </P>
        </Section>

        <Section id="cards" title="Other games (Ludo, UNO…)">
          <P>
            An admin picks the group&apos;s other games from the list in Settings (Ludo, Carrom, UNO, Teen Patti, Tekken…) or types any name. Each game has <b className="text-foreground">its own rating table</b>, starting at 0 every month,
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

        <Section id="chain" title="Chain Five: how to play">
          <P>
            A card-and-board game for your group, played online with everyone on their own phone. Play a card, put a chip on the board, and be first to make
            lines of <b className="text-foreground">five in a row</b>. Open it from a group&apos;s Chain Five tab. A group has one game going at a time.
          </P>
          <h3 className="font-semibold">The board and the cards</h3>
          <P>
            Two decks of cards with no jokers (104 cards). The board has 100 spaces. Every card except the Jacks is on it <b className="text-foreground">twice</b>,
            and the four corners are free spaces that count as everyone&apos;s chip.
          </P>
          <h3 className="font-semibold">Players and teams</h3>
          <P>
            2, 3, 4, 6, 8, 9, 10 or 12 players, each with an account. Up to 3 play on their own; more play in 2 or 3 teams (Blue, Green and Red). Seats alternate
            teams, so no two teammates play one after the other. Whoever made the game, or an admin, starts it. Everyone is dealt a hand, and the first seat plays first.
          </P>
          <Examples
            head={["Players", "Teams", "Cards each", "Lines to win"]}
            rows={[
              ["2", "2 (on your own)", 7, 2],
              ["3", "3 (on your own)", 6, 1],
              ["4", "2 of 2", 6, 2],
              ["6", "2 of 3, or 3 of 2", 5, "2 or 1"],
              ["8", "2 of 4", 4, 2],
              ["9", "3 of 3", 4, 1],
              ["10", "2 of 5", 3, 2],
              ["12", "2 of 6, or 3 of 4", 3, "2 or 1"],
            ]}
          />
          <h3 className="font-semibold">Your turn</h3>
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm leading-relaxed text-muted">
            <li>
              <b className="text-foreground">Dead card?</b> If both spaces for a card in your hand already have chips, you can swap it for a new card. Once a turn, before you play.
            </li>
            <li>
              <b className="text-foreground">Play a card</b> and put a chip of your colour on an open space that shows the same card. Each card has two spaces: pick either.
            </li>
            <li>
              <b className="text-foreground">Draw.</b> The app gives you a new card at once and passes the turn. You never have to remember to draw.
            </li>
          </ol>
          <h3 className="font-semibold">Jacks</h3>
          <P>
            Jacks are not on the board. <b className="text-foreground">Two-eyed Jacks</b> (♦ diamonds and ♣ clubs) are wild: put your chip on any open space.{" "}
            <b className="text-foreground">One-eyed Jacks</b> (♠ spades and ♥ hearts) take one opponent&apos;s chip off the board instead, but never a chip in a
            finished line. You can&apos;t put a chip down with a one-eyed Jack.
          </P>
          <h3 className="font-semibold">Lines and winning</h3>
          <P>
            A line is five of your chips in a row, across, down or diagonally. A free corner can be one of the five. Once a line is made its chips are safe: no
            one-eyed Jack can take them off. The app finds your lines for you.
          </P>
          <P>
            With <b className="text-foreground">2 teams</b> (or 2 players) you need <b className="text-foreground">two lines</b> to win; with{" "}
            <b className="text-foreground">3 teams</b> (or 3 players) you need <b className="text-foreground">one</b>. Your second line may share one chip with your
            first, but no more. If the deck runs out, the played cards are shuffled into a new deck. Whoever made the game, or an admin, can end it early with no winner.
          </P>
          <h3 className="font-semibold">Tips and manners</h3>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed text-muted">
            <li>Keep your hand secret, even from your teammates: no telling them which cards you hold or where to play.</li>
            <li>Save two-eyed Jacks to finish a line, and one-eyed Jacks to break an opponent&apos;s four in a row.</li>
            <li>Block as well as build: a chip on the open end of an opponent&apos;s row of three or four can be worth more than one on your own.</li>
          </ul>
        </Section>
      </div>
    </Screen>
  );
}
