"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { ShareCardButton } from "@/components/share-card";
import { SignedIn } from "@/components/signed-in";
import { Empty, Icon, Screen, TopBar } from "@/components/ui";
import { plural, shortDate } from "@/lib/format";
import { gameEmoji } from "@/lib/game/game-list";
import type { Match } from "@/lib/game/types";
import { reviewYear, yearInReview, type Award, type PlayerYear } from "@/lib/game/year";
import { GroupLoader } from "../group-screen";
import { useGroupContext } from "../context";

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const EMOJI: Record<string, string> = {
  scorer: "⚽",
  wins: "🏆",
  rate: "🎯",
  streak: "🔥",
  regular: "🗓️",
  busy: "🎮",
  cards: "🃏",
  chain: "🔗",
};

export default function YearScreen() {
  return (
    <SignedIn>
      {(userId) => (
        <GroupLoader userId={userId}>
          <Review />
        </GroupLoader>
      )}
    </SignedIn>
  );
}

function Review() {
  const { view, data, name } = useGroupContext();
  const params = useSearchParams();
  const asked = Number(params.get("year"));
  const year = Number.isInteger(asked) && asked > 2000 ? asked : reviewYear(new Date().toISOString());
  const review = useMemo(() => yearInReview(data, year), [data, year]);
  const names = (ids: string[]) => ids.map(name).join(" & ");
  // A match read from one side: that player's side first, or the winner's when no player is given.
  const score = (m: Match, first?: string) => {
    const flip = first ? m.sideB.includes(first) : m.goalsB > m.goalsA;
    const [a, b, ga, gb] = flip ? [m.sideB, m.sideA, m.goalsB, m.goalsA] : [m.sideA, m.sideB, m.goalsA, m.goalsB];
    return (
      <>
        {names(a)} <span className="num whitespace-nowrap">{ga}-{gb}</span> {names(b)}
      </>
    );
  };

  const back = `/groups/${view.id}`;
  if (!review.matches && !review.cardGames && !review.chainGames) {
    return (
      <Screen wide>
        <TopBar back={back} title={view.name} />
        <Empty title={`No games in ${year}`}>Once your group has played, its year in review shows here.</Empty>
      </Screen>
    );
  }

  const busiestMonth = review.byMonth.indexOf(Math.max(...review.byMonth));
  const most = Math.max(1, ...review.byMonth);

  return (
    <Screen wide>
      <TopBar back={back} title={view.name} />

      <header className="flex flex-col gap-2">
        <p className="label">{view.name} · the year in review</p>
        <h1 className="display glow text-6xl md:text-7xl">{year}</h1>
        <p className="text-muted">
          Every result your group saved this year, apart from any still disputed. {review.busiestNight && `The busiest night was ${shortDate(review.busiestNight.date)}, with ${plural(review.busiestNight.matches, "match", "matches")}.`}
        </p>
        <div>
          <ShareCardButton title={`${view.name}: ${year} in review`} label="Share our year" request={() => ({ kind: "year", groupId: view.id, year })} />
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="The year in numbers">
        <Tile value={review.matches} label={review.matches === 1 ? "match" : "matches"} />
        <Tile value={review.goals} label={review.goals === 1 ? "goal" : "goals"} />
        <Tile value={review.nights} label={review.nights === 1 ? "game night" : "game nights"} />
        {review.cardGames > 0 ? <Tile value={review.cardGames} label={review.cardGames === 1 ? "card game" : "card games"} /> : <Tile value={review.players.length} label="players" />}
        {review.chainGames > 0 && <Tile value={review.chainGames} label={review.chainGames === 1 ? "Chain Five game" : "Chain Five games"} />}
      </section>

      {review.awards.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="label">The awards</h2>
          <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {review.awards.map((a) => (
              <AwardCard key={a.id} award={a} who={names(a.playerIds)} />
            ))}
          </ul>
        </section>
      )}

      {(review.moments.length > 0 || review.rivalry) && (
        <section className="grid gap-3 md:grid-cols-2">
          {review.moments.map((m) => (
            <div key={m.title} className="card flex flex-col gap-1 p-5">
              <h2 className="label">{m.title}</h2>
              <p className="text-xl font-bold">{score(m.match)}</p>
              <p className="text-sm text-muted">{shortDate(m.match.playedAt)}</p>
            </div>
          ))}
          {review.rivalry && (
            <div className="card flex flex-col gap-1 p-5 md:col-span-2">
              <h2 className="label">Rivalry of the year</h2>
              <p className="text-xl font-bold">
                {name(review.rivalry.a)} v {name(review.rivalry.b)}
              </p>
              <p className="text-sm text-muted">
                {plural(review.rivalry.played, "meeting")} · {name(review.rivalry.a)} won {review.rivalry.winsA}, {name(review.rivalry.b)} won {review.rivalry.winsB}
                {review.rivalry.draws > 0 && `, ${plural(review.rivalry.draws, "draw")}`} · goals {review.rivalry.goalsA}-{review.rivalry.goalsB}
              </p>
            </div>
          )}
        </section>
      )}

      {review.matches > 0 && (
        <section className="card flex flex-col gap-3 p-5">
          <h2 className="label">Month by month</h2>
          <div className="flex h-32 items-end gap-1.5" role="img" aria-label={`Matches each month. Busiest: ${MONTH_NAMES[busiestMonth]}, with ${review.byMonth[busiestMonth]}.`}>
            {review.byMonth.map((n, i) => (
              <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                {n > 0 && <span className="num text-[11px] text-muted">{n}</span>}
                <div className={`w-full rounded-t-md ${i === busiestMonth ? "bg-accent" : "bg-foreground/15"}`} style={{ height: `${(n / most) * 100}%`, minHeight: n ? 4 : 0 }} />
              </div>
            ))}
          </div>
          <div className="flex gap-1.5" aria-hidden>
            {MONTHS.map((m, i) => (
              <span key={i} className="flex-1 text-center text-[11px] text-muted">
                {m}
              </span>
            ))}
          </div>
        </section>
      )}

      {review.cardChampions.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="label">Card game champions</h2>
          <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {review.cardChampions.map((c) => (
              <li key={c.game.id} className="card flex items-center gap-4 p-4">
                <span className="text-3xl" aria-hidden>
                  {gameEmoji(c.game.name)}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-bold">{c.game.name}: {names(c.playerIds)}</span>
                  <span className="text-sm text-muted">
                    {plural(c.wins, "win")} of {plural(c.played, "game")}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {review.players.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="label">Everyone&apos;s year</h2>
          <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {review.players.map((p) => (
              <PlayerCard key={p.playerId} p={p} me={p.playerId === view.me} name={name} score={score} href={`/groups/${view.id}/players/${p.playerId}`} />
            ))}
          </ul>
        </section>
      )}

      <p className="text-center text-sm text-muted">
        Here&apos;s to {year + 1}. <Link href={back} className="font-semibold underline">Back to the group</Link>
      </p>
    </Screen>
  );
}

function Tile({ value, label }: { value: number; label: string }) {
  return (
    <div className="card flex flex-col gap-0.5 p-4">
      <span className="display num text-4xl">{value}</span>
      <span className="text-sm text-muted">{label}</span>
    </div>
  );
}

function AwardCard({ award, who }: { award: Award; who: string }) {
  return (
    <li className="card flex items-center gap-4 p-4">
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-foreground/[0.06] text-2xl" aria-hidden>
        {EMOJI[award.id] ?? "⭐"}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="label">{award.title}</span>
        <span className="truncate text-lg font-bold">{who}</span>
        <span className="text-sm text-muted">
          {award.value}
          {award.detail && ` · ${award.detail}`}
        </span>
      </span>
    </li>
  );
}

function PlayerCard({
  p,
  me,
  name,
  score,
  href,
}: {
  p: PlayerYear;
  me: boolean;
  name: (id: string) => string;
  score: (m: Match, first?: string) => React.ReactNode;
  href: string;
}) {
  return (
    <li className={`card flex flex-col gap-2 p-4 ${me ? "ring-2 ring-accent" : ""}`}>
      <Link href={href} className="flex items-center gap-2 font-bold">
        <span className="min-w-0 flex-1 truncate text-lg">
          {name(p.playerId)}
          {me && <span className="font-normal text-muted"> · you</span>}
        </span>
        <Icon name="arrow" size={18} className="shrink-0 text-muted" />
      </Link>
      {p.played > 0 && (
        <p className="text-sm">
          <span className="num font-semibold">
            {p.won}-{p.drawn}-{p.lost}
          </span>{" "}
          <span className="text-muted">
            W-D-L · {plural(p.goalsFor, "goal")} scored, {p.goalsAgainst} let in
          </span>
        </p>
      )}
      <p className="text-sm text-muted">
        {[p.nights > 0 && plural(p.nights, "game night"), p.cardWins > 0 && plural(p.cardWins, "card game win")].filter(Boolean).join(" · ") || "No game nights"}
      </p>
      {p.bestWin && <p className="text-sm">Best win: {score(p.bestWin, p.playerId)}</p>}
      {p.mostPlayed && (
        <p className="text-sm text-muted">
          Played {name(p.mostPlayed.opponent)} most: {p.mostPlayed.played} times, won {p.mostPlayed.won}, lost {p.mostPlayed.lost}
        </p>
      )}
    </li>
  );
}
