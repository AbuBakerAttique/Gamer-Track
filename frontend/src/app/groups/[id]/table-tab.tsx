"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CountUp, Crown, Icon, Medal, Segmented, podiumClass, signed } from "@/components/ui";
import { gameEmoji } from "@/lib/game/game-list";
import { monthName } from "@/lib/format";
import { byGoalPoints, oneList } from "@/lib/game/rankings";
import type { Row, Size } from "@/lib/game/types";
import { seasonTables } from "@/lib/game/views";
import { gamesWithTables } from "@/lib/game/card-games";
import { CardTableView } from "./card-games";
import { StreakChip, TitleChips, sizeKey, useGroupContext } from "./context";
import { PublicPageCard } from "./public-page";
import { useFlip } from "./use-flip";
import { YearCard } from "./year/year-card";

type Metric = "rating" | "points";

/** Football's tables, or a card game's. The game picker shows once the group has a card game. */
export function TableTab() {
  const { data } = useGroupContext();
  const [gameId, setGameId] = useState<string>("football");
  const games = gamesWithTables(data.games, data.cardResults);
  const game = games.find((g) => g.id === gameId);
  return (
    <>
      <YearCard />
      {games.length > 0 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Game">
          {[{ id: "football", label: "⚽ FIFA / EA FC" }, ...games.map((g) => ({ id: g.id, label: `${gameEmoji(g.name)} ${g.name}` }))].map((g) => (
            <button
              key={g.id}
              className={`tag min-h-10 shrink-0 px-4 font-bold ${(game?.id ?? "football") === g.id ? "bg-accent text-on-accent" : ""}`}
              aria-pressed={(game?.id ?? "football") === g.id}
              onClick={() => setGameId(g.id)}
            >
              {g.label}
            </button>
          ))}
        </div>
      )}
      {game ? <CardTableView key={game.id} game={game} /> : <FootballTable />}
    </>
  );
}

function FootballTable() {
  const { view, data, name } = useGroupContext();
  const [size, setSize] = useState<Size>(view.session?.size ?? 1);
  const [metric, setMetric] = useState<Metric>("rating");
  const [season, setSeason] = useState<string>("current");

  const tables = useMemo(() => {
    if (season === "current") return view.tables.season;
    if (season === "all") return view.tables.allTime;
    return seasonTables(data, season, new Date().toISOString());
  }, [season, view, data]);

  const table = tables[sizeKey(size)];
  const ranked = table.ranked;
  // Everyone in one list, best first: a new player on 0 sits above anyone below 0.
  const rows = oneList(table, metric === "points" ? byGoalPoints : undefined);
  const flip = useFlip(rows.map((r) => r.playerId).join() + metric);
  const longest = view.longestWinStreak[sizeKey(size)];
  const showTonight = season === "current" && !!view.session;
  const caption =
    season === "current" ? `${monthName(view.season)} season · ratings start at 0` : season === "all" ? "All time" : `${monthName(season)} season`;

  return (
    <>
      <div className="grid gap-3 md:grid-cols-2">
        <Segmented<Size> label="Table" value={size} onChange={setSize} options={[{ value: 1, label: "1v1" }, { value: 2, label: "2v2" }]} />
        <Segmented<Metric> label="Order by" value={metric} onChange={setMetric} options={[{ value: "rating", label: "Rating" }, { value: "points", label: "Goal Points" }]} />
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Season">
        {[{ id: "current", label: "This month" }, { id: "all", label: "All time" }, ...view.seasons.map((s) => ({ id: s.season, label: monthName(s.season) }))].map((s) => (
          <button key={s.id} className={`tag min-h-9 shrink-0 px-3 ${season === s.id ? "border-accent bg-accent text-on-accent" : ""}`} aria-pressed={season === s.id} onClick={() => setSeason(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      <p className="-mt-2 flex flex-wrap gap-x-3 text-sm text-muted">
        {caption}
        <Link href="/rules" className="font-semibold text-accent underline">
          How points work
        </Link>
      </p>

      {ranked.length === 0 && table.unranked.every((r) => r.played === 0) ? (
        <div className="card flex flex-col items-center gap-3 px-6 py-10 text-center">
          <Icon name="trophy" size={36} className="text-accent" />
          <p className="text-lg font-bold">No {size === 1 ? "1v1" : "2v2"} matches yet</p>
          <p className="max-w-sm text-sm text-muted">
            Start a session on the Tonight tab, tick who is here, and save your first result. The table fills in by itself.
          </p>
          <Link href={`/groups/${view.id}?tab=tonight`} replace className="btn-primary">
            Go to Tonight
          </Link>
          {table.unranked.length > 0 && (
            <p className="text-xs text-muted">
              {table.unranked.length} {table.unranked.length === 1 ? "player" : "players"} ready: {table.unranked.map((r) => name(r.playerId)).join(", ")}
            </p>
          )}
        </div>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-3 pl-3 pr-1 font-semibold sm:pl-4">#</th>
                <th className="px-1 font-semibold">Player</th>
                <th className="hidden px-1 text-right font-semibold sm:table-cell" title="Played">P</th>
                <th className="px-1 text-right font-semibold whitespace-nowrap" title="Wins - draws - losses">W-D-L</th>
                <th className="px-1 text-right font-semibold" title="Total goals scored">Goals</th>
                <th className="px-1 text-right font-semibold">GD</th>
                <th className="px-1 pr-3 text-right font-semibold sm:pr-4">{metric === "rating" ? "Rating" : "Pts"}</th>
                {showTonight && <th className="pr-3 text-right font-semibold sm:pr-4">Tonight</th>}
              </tr>
            </thead>
            <tbody ref={flip}>
              {/* Players with fewer than 3 matches are in the list too, where their rating puts them, without a place number. */}
              {rows.map((r) => (
                <TableRow key={r.playerId} row={r} rank={r.rank} metric={metric} size={size} tonight={showTonight} current={season === "current"} />
              ))}
            </tbody>
          </table>
          {table.unranked.length > 0 && <p className="border-t border-white/10 px-4 py-3 text-xs text-muted">– means fewer than 3 matches: no place in the table yet. New means no matches yet; everyone starts on a rating of 0.</p>}
        </div>
      )}

      {season === "current" && (
        <section className="flex flex-col gap-2 text-sm">
          {longest && longest.length >= 2 && (
            <p>
              <span className="text-muted">Longest win streak this month: </span>
              {longest.playerIds.map(name).join(", ")}, {longest.length}
            </p>
          )}
          {view.groupWeeklyStreak >= 2 && (
            <p>
              <span className="text-muted">The group has played </span>
              {view.groupWeeklyStreak} weeks in a row
            </p>
          )}
        </section>
      )}
      {season !== "current" && season !== "all" && (
        <p className="text-sm">
          <span className="text-muted">Champion: </span>
          {view.seasons.find((s) => s.season === season)?.champions[sizeKey(size)] ? (
            <span className="inline-flex items-center gap-1 font-semibold text-gold">
              <Icon name="star" size={12} />
              {name(view.seasons.find((s) => s.season === season)!.champions[sizeKey(size)]!)}
            </span>
          ) : (
            "nobody ranked"
          )}
        </p>
      )}
      <PublicPageCard />
    </>
  );
}

function TableRow({ row, rank, metric, size, tonight, current }: { row: Row; rank: number | null; metric: Metric; size: Size; tonight: boolean; current: boolean }) {
  const { view, name } = useGroupContext();
  const me = row.playerId === view.me;
  // A member shown by first name (or a name the group gave them) also gets their @username, so two Alis can be told apart.
  const username = view.players.find((p) => p.id === row.playerId)?.username;
  const handle = username && username !== name(row.playerId) ? username : null;
  // First, second and third: gold, silver and bronze medals, and a wash of that colour on the row.
  const podium = podiumClass(rank);
  const value = Math.round(metric === "rating" ? row.rating : row.goalPoints);
  return (
    <tr data-flip={row.playerId} className={`border-t border-white/8 ${podium} ${me ? "bg-white/6" : ""} ${rank === null ? "text-muted" : ""}`}>
      <td className="py-3 pl-3 pr-1 num font-semibold sm:pl-4">
        <Medal rank={rank} />
      </td>
      <td className="px-1">
        <Link href={`/groups/${view.id}/players/${row.playerId}`} className="flex flex-wrap items-center gap-1">
          {rank === 1 && <Crown />}
          <span className={`font-semibold ${rank === 1 ? "text-gold" : ""}`}>{name(row.playerId)}</span>
          {handle && <span className="text-xs text-muted">(@{handle})</span>}
          {current && <TitleChips playerId={row.playerId} size={size} />}
          {current && <StreakChip playerId={row.playerId} size={size} />}
        </Link>
      </td>
      <td className="hidden px-1 text-right tabular-nums sm:table-cell">{row.played}</td>
      <td className="px-1 text-right tabular-nums whitespace-nowrap">
        {row.won}-{row.drawn}-{row.lost}
      </td>
      <td className="px-1 text-right tabular-nums">{row.goalsFor}</td>
      <td className="px-1 text-right tabular-nums">{signed(Math.round(row.adjustedDiff * 10) / 10)}</td>
      <td className="px-1 pr-3 text-right font-bold sm:pr-4">
        {row.played === 0 ? (
          // No matches yet: everyone starts on 0, but showing it before a game says nothing.
          <span className="text-xs font-semibold text-muted">New</span>
        ) : rank === 1 ? (
          // The leader: big number, in star gold, with the star.
          <span className="inline-flex items-center gap-1 text-gold">
            <Icon name="star" size={12} />
            <CountUp value={value} className="num text-lg" />
          </span>
        ) : (
          <CountUp value={value} />
        )}
      </td>
      {tonight && <td className={`pr-3 text-right sm:pr-4 tabular-nums ${row.tonight > 0 ? "text-gain" : row.tonight < 0 ? "text-danger" : "text-muted"}`}>{signed(Math.round(row.tonight))}</td>}
    </tr>
  );
}
