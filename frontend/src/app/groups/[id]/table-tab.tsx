"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CountUp, Empty, Segmented, signed } from "@/components/ui";
import { monthName } from "@/lib/format";
import { byGoalPoints } from "@/lib/game/rankings";
import type { Row, Size } from "@/lib/game/types";
import { seasonTables } from "@/lib/game/views";
import { StreakChip, TitleChips, sizeKey, useGroupContext } from "./context";
import { PublicPageCard } from "./public-page";
import { useFlip } from "./use-flip";

type Metric = "rating" | "points";

export function TableTab() {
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
  const sort = (rows: Row[]) => (metric === "points" ? [...rows].sort(byGoalPoints) : rows);
  const ranked = sort(table.ranked);
  const flip = useFlip(ranked.map((r) => r.playerId).join() + metric);
  const longest = view.longestWinStreak[sizeKey(size)];
  const showTonight = season === "current" && !!view.session;
  const caption =
    season === "current" ? `${monthName(view.season)} season · ratings start at 1000` : season === "all" ? "All time" : `${monthName(season)} season`;

  return (
    <>
      <Segmented<Size> label="Table" value={size} onChange={setSize} options={[{ value: 1, label: "1v1" }, { value: 2, label: "2v2" }]} />
      <Segmented<Metric> label="Order by" value={metric} onChange={setMetric} options={[{ value: "rating", label: "Rating" }, { value: "points", label: "Goal Points" }]} />
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Season">
        {[{ id: "current", label: "This month" }, { id: "all", label: "All time" }, ...view.seasons.map((s) => ({ id: s.season, label: monthName(s.season) }))].map((s) => (
          <button key={s.id} className={`tag min-h-9 shrink-0 px-3 ${season === s.id ? "bg-foreground text-background" : ""}`} aria-pressed={season === s.id} onClick={() => setSeason(s.id)}>
            {s.label}
          </button>
        ))}
      </div>
      <p className="-mt-2 text-sm text-muted">{caption}</p>

      {ranked.length === 0 && table.unranked.length === 0 ? (
        <Empty title="No matches yet">Results show here once they are played.</Empty>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-3 pl-4 pr-1 font-semibold">#</th>
                <th className="px-1 font-semibold">Player</th>
                <th className="px-1 text-right font-semibold">P</th>
                <th className="px-1 text-right font-semibold whitespace-nowrap">W-D-L</th>
                <th className="px-1 text-right font-semibold">GD</th>
                <th className="px-1 pr-4 text-right font-semibold">{metric === "rating" ? "Rating" : "Pts"}</th>
                {showTonight && <th className="pr-4 text-right font-semibold">Tonight</th>}
              </tr>
            </thead>
            <tbody ref={flip}>
              {ranked.map((r, i) => (
                <TableRow key={r.playerId} row={r} rank={i + 1} metric={metric} size={size} tonight={showTonight} current={season === "current"} />
              ))}
            </tbody>
          </table>
          {table.unranked.length > 0 && (
            <div className="border-t border-foreground/10 px-4 py-3">
              <p className="label mb-2">Fewer than 3 matches</p>
              <ul className="flex flex-col gap-1 text-sm">
                {sort(table.unranked).map((r) => (
                  <li key={r.playerId} className="flex items-center justify-between">
                    <Link href={`/groups/${view.id}/players/${r.playerId}`} className="font-semibold">
                      {name(r.playerId)}
                    </Link>
                    <span className="text-muted tabular-nums">
                      played {r.played}
                      {r.played > 0 && ` · ${Math.round(metric === "rating" ? r.rating : r.goalPoints)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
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
          {view.seasons.find((s) => s.season === season)?.champions[sizeKey(size)]
            ? name(view.seasons.find((s) => s.season === season)!.champions[sizeKey(size)]!)
            : "nobody ranked"}
        </p>
      )}
      <PublicPageCard />
    </>
  );
}

function TableRow({ row, rank, metric, size, tonight, current }: { row: Row; rank: number; metric: Metric; size: Size; tonight: boolean; current: boolean }) {
  const { view, name } = useGroupContext();
  const me = row.playerId === view.me;
  return (
    <tr data-flip={row.playerId} className={`border-t border-foreground/5 ${me ? "bg-foreground/5" : ""}`}>
      <td className={`py-3 pl-4 pr-1 font-black tabular-nums ${rank === 1 ? "text-gold" : "text-muted"}`}>{rank}</td>
      <td className="px-1">
        <Link href={`/groups/${view.id}/players/${row.playerId}`} className="flex flex-wrap items-center gap-1">
          <span className="font-semibold">{name(row.playerId)}</span>
          {current && <TitleChips playerId={row.playerId} size={size} />}
          {current && <StreakChip playerId={row.playerId} size={size} />}
        </Link>
      </td>
      <td className="px-1 text-right tabular-nums">{row.played}</td>
      <td className="px-1 text-right tabular-nums whitespace-nowrap">
        {row.won}-{row.drawn}-{row.lost}
      </td>
      <td className="px-1 text-right tabular-nums">{signed(Math.round(row.adjustedDiff * 10) / 10)}</td>
      <td className="px-1 pr-4 text-right font-bold">
        <CountUp value={Math.round(metric === "rating" ? row.rating : row.goalPoints)} />
      </td>
      {tonight && <td className={`pr-4 text-right tabular-nums ${row.tonight > 0 ? "text-accent" : row.tonight < 0 ? "text-danger" : "text-muted"}`}>{signed(Math.round(row.tonight))}</td>}
    </tr>
  );
}
