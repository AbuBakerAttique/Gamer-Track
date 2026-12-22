"use client";

import { useState } from "react";
import { Empty, Segmented, signed } from "@/components/ui";
import { byGoalPoints } from "@/lib/game/rankings";
import type { Size, Tables } from "@/lib/game/types";

type Metric = "rating" | "points";
type Period = "season" | "allTime";

/** The rating and Goal Points tables for visitors: no links, no titles, no tonight column. */
export function PublicTables({ tables, names, seasonLabel }: { tables: Record<Period, Tables>; names: Record<string, string>; seasonLabel: string }) {
  const [size, setSize] = useState<Size>(1);
  const [metric, setMetric] = useState<Metric>("rating");
  const [period, setPeriod] = useState<Period>("season");
  const table = tables[period][size === 1 ? "1v1" : "2v2"];
  const ranked = metric === "points" ? [...table.ranked].sort(byGoalPoints) : table.ranked;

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
      <p className="-mt-1 text-sm text-muted">{period === "season" ? `${seasonLabel} · ratings start at 1000` : "All time"}</p>
      {ranked.length === 0 && table.unranked.length === 0 ? (
        <Empty title="No matches yet" />
      ) : (
        <div className="card overflow-x-auto p-0">
          {ranked.length > 0 && (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-3 pl-3 pr-1 font-semibold sm:pl-4">#</th>
                  <th className="px-1 font-semibold">Player</th>
                  <th className="hidden px-1 text-right font-semibold sm:table-cell" title="Played">P</th>
                  <th className="px-1 text-right font-semibold whitespace-nowrap" title="Wins - draws - losses">W-D-L</th>
                  <th className="px-1 text-right font-semibold">GD</th>
                  <th className="px-1 pr-3 text-right font-semibold sm:pr-4">{metric === "rating" ? "Rating" : "Pts"}</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((r, i) => (
                  <tr key={r.playerId} className="border-t border-foreground/5">
                    <td className={`py-3 pl-3 pr-1 font-black sm:pl-4 tabular-nums ${i === 0 ? "text-gold" : "text-muted"}`}>{i + 1}</td>
                    <td className="px-1 font-semibold">{names[r.playerId] ?? "Someone"}</td>
                    <td className="hidden px-1 text-right tabular-nums sm:table-cell">{r.played}</td>
                    <td className="px-1 text-right tabular-nums whitespace-nowrap">
                      {r.won}-{r.drawn}-{r.lost}
                    </td>
                    <td className="px-1 text-right tabular-nums">{signed(Math.round(r.adjustedDiff * 10) / 10)}</td>
                    <td className="px-1 pr-3 text-right font-bold tabular-nums sm:pr-4">{Math.round(metric === "rating" ? r.rating : r.goalPoints)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {table.unranked.length > 0 && (
            <div className={`${ranked.length ? "border-t" : ""} border-foreground/10 px-4 py-3`}>
              <p className="label mb-2">Fewer than 3 matches</p>
              <ul className="flex flex-col gap-1 text-sm">
                {table.unranked.map((r) => (
                  <li key={r.playerId} className="flex justify-between">
                    <span className="font-semibold">{names[r.playerId] ?? "Someone"}</span>
                    <span className="text-muted tabular-nums">played {r.played}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
