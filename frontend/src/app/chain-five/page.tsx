import type { Metadata } from "next";
import { Screen, TopBar } from "@/components/ui";

export const metadata: Metadata = {
  title: "Chain Five rules",
  description: "How to play Chain Five: the board, Jacks, teams and winning.",
};

// Keep in step with lib/game/chain.ts and migration 20261225120000_chain_five.sql.

function Card({ children }: { children: React.ReactNode }) {
  return <section className="card flex flex-col gap-3 p-5">{children}</section>;
}

/** A small table: one row per number of players. */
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

export default function ChainFiveRules() {
  return (
    <Screen wide>
      <TopBar back="/?all=1" title="Chain Five rules" />
      <h1 className="display text-4xl">How to play Chain Five</h1>
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Card>
          <P>
            A card-and-board game for your group, played online with everyone on their own phone. Play a card, put a chip on the board, and be first to make
            lines of <b className="text-foreground">five in a row</b>. Open it from a group&apos;s Chain Five tab. A group has one game going at a time.
          </P>
        </Card>
        <Card>
          <h2 className="text-xl font-bold">The board and the cards</h2>
          <P>
            Two decks of cards with no jokers (104 cards). The board has 100 spaces. Every card except the Jacks is on it{" "}
            <b className="text-foreground">twice</b>, and the four corners are free spaces that count as everyone&apos;s chip.
          </P>
        </Card>
        <Card>
          <h2 className="text-xl font-bold">Players and teams</h2>
          <P>
            2, 3, 4, 6, 8, 9, 10 or 12 players, each with an account. Up to 3 play on their own; more play in 2 or 3 teams (Blue, Green and Red). Seats
            alternate teams, so no two teammates play one after the other. Whoever made the game, or an admin, starts it. Everyone is dealt a hand, and the
            first seat plays first.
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
        </Card>
        <Card>
          <h2 className="text-xl font-bold">Your turn</h2>
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm leading-relaxed text-muted">
            <li>
              <b className="text-foreground">Dead card?</b> If both spaces for a card in your hand already have chips, you can swap it for a new card. Once a
              turn, before you play.
            </li>
            <li>
              <b className="text-foreground">Play a card</b> and put a chip of your colour on an open space that shows the same card. Each card has two spaces:
              pick either.
            </li>
            <li>
              <b className="text-foreground">Draw.</b> The app gives you a new card at once and passes the turn. You never have to remember to draw.
            </li>
          </ol>
        </Card>
        <Card>
          <h2 className="text-xl font-bold">Jacks</h2>
          <P>
            Jacks are not on the board. <b className="text-foreground">Two-eyed Jacks</b> (♦ diamonds and ♣ clubs) are wild: put your chip on any open space.{" "}
            <b className="text-foreground">One-eyed Jacks</b> (♠ spades and ♥ hearts) take one opponent&apos;s chip off the board instead, but never a chip in a
            finished line. You can&apos;t put a chip down with a one-eyed Jack.
          </P>
        </Card>
        <Card>
          <h2 className="text-xl font-bold">Lines and winning</h2>
          <P>
            A line is five of your chips in a row, across, down or diagonally. A free corner can be one of the five. Once a line is made its chips are safe: no
            one-eyed Jack can take them off. The app finds your lines for you.
          </P>
          <P>
            With <b className="text-foreground">2 teams</b> (or 2 players) you need <b className="text-foreground">two lines</b> to win; with{" "}
            <b className="text-foreground">3 teams</b> (or 3 players) you need <b className="text-foreground">one</b>. Your second line may share one chip with
            your first, but no more. If the deck runs out, the played cards are shuffled into a new deck. Whoever made the game, or an admin, can end it early
            with no winner.
          </P>
        </Card>
        <Card>
          <h2 className="text-xl font-bold">Points</h2>
          <P>
            Every line of five your team makes is worth <b className="text-foreground">5 points</b>. Winning the game adds{" "}
            <b className="text-foreground">5 more</b>, and losing takes <b className="text-foreground">5 off</b>. In teams, every teammate gets the
            team&apos;s points. A game ended early gives nobody points.
          </P>
          <Examples
            head={["Game", "Points"]}
            rows={[
              ["Win with 2 lines", "5 + 5 + 5 = 15"],
              ["Win with 1 line (3 teams)", "5 + 5 = 10"],
              ["Lose, having made 1 line", "5 − 5 = 0"],
              ["Lose with no lines", "−5"],
            ]}
          />
          <P>Points add up in the Chain Five tab: a table for this month that starts from 0 on the 1st, and an all-time total.</P>
        </Card>
        <Card>
          <h2 className="text-xl font-bold">Tips and manners</h2>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed text-muted">
            <li>Keep your hand secret, even from your teammates: no telling them which cards you hold or where to play.</li>
            <li>Save two-eyed Jacks to finish a line, and one-eyed Jacks to break an opponent&apos;s four in a row.</li>
            <li>Block as well as build: a chip on the open end of an opponent&apos;s row of three or four can be worth more than one on your own.</li>
          </ul>
        </Card>
      </div>
    </Screen>
  );
}
