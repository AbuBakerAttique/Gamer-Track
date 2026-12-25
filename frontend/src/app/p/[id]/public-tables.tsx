"use client";

import { useState } from "react";
import { Crown, Empty, Medal, Segmented, podiumClass, signed } from "@/components/ui";
import { byGoalPoints, oneList } from "@/lib/game/rankings";
import type { Size, Tables } from "@/lib/game/types";

type Metric = "rating" | "points";
type Period = "season" | "allTime";

/** The rating and Goal Points tables for visitors: no links, no titles, no tonight column. */
export function PublicTables({ tables, names, seasonLabel }: { tables: Record<Period, Tables>; names: Record<string, string>; seasonLabel: string }) {
  const [size, setSize] = useState<Size>(1);
  const [metric, setMetric] = useState<Metric>("rating");
  const [period, setPeriod] = useState<Period>("season");
  const table = tables[period][size === 1 ? "1v1" : "2v2"];
  // Everyone in one list, best first; only players with 3 or more matches get a place number.
  const rows = oneList(table, metric === "points" ? byGoalPoints : undefined);

  return (
    <section className="flex flex-col gap-3">
      <Segmented<Size>
        label="Table"
        value={size}
        onChange={setSize}
        options={[
          { value: 1, label: "1v1" },
          { value: 2, label: "2v2" },
        ]}
      />
      <Segmented<Metric>
        label="Order by"
        value={metric}
        onChange={setMetric}
        options={[
          { value: "rating", label: "Rating" },
          { value: "points", label: "Goal Points" },
        ]}
      />
      <Segmented<Period>
        label="Season"
        value={period}
        onChange={setPeriod}
        options={[
          { value: "season", label: "This month" },
          { value: "allTime", label: "All time" },
        ]}
      />
      <p className="-mt-1 text-sm text-muted">{period === "season" ? `${seasonLabel} · ratings start at 0` : "All time"}</p>
      {rows.length === 0 ? (
        <Empty title="No matches yet" />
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
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.playerId} className={`border-t border-foreground/5 ${podiumClass(r.rank)} ${r.rank === null ? "text-muted" : ""}`}>
                  <td className="py-3 pl-3 pr-1 num font-semibold sm:pl-4">
                    <Medal rank={r.rank} />
                  </td>
                  <td className={`px-1 font-semibold ${r.rank === 1 ? "text-gold" : ""}`}>
                    {r.rank === 1 && <Crown />} {names[r.playerId] ?? "Someone"}
                  </td>
                  <td className="hidden px-1 text-right tabular-nums sm:table-cell">{r.played}</td>
                  <td className="px-1 text-right tabular-nums whitespace-nowrap">
                    {r.won}-{r.drawn}-{r.lost}
                  </td>
                  <td className="px-1 text-right tabular-nums">{r.goalsFor}</td>
      <td className="px-1 text-right tabular-nums">{signed(Math.round(r.adjustedDiff * 10) / 10)}</td>
                  <td className="px-1 pr-3 text-right font-bold tabular-nums sm:pr-4">{Math.round(metric === "rating" ? r.rating : r.goalPoints)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.some((r) => r.rank === null) && <p className="border-t border-foreground/10 px-4 py-3 text-xs text-muted">– means fewer than 3 matches: no place in the table yet.</p>}
        </div>
      )}
    </section>
  );
}
