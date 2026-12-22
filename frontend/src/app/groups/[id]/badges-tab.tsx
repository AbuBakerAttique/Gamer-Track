"use client";

import { useMemo, useState } from "react";
import { BadgeCard } from "@/components/badge-card";
import { Segmented } from "@/components/ui";
import { BADGES, TITLES } from "@/lib/game/badge-info";
import { earnedBadges } from "@/lib/game/badges";
import type { StreakSet } from "@/lib/game/types";
import { Stats } from "@/lib/game/views";
import { useGroupContext } from "./context";

type Show = "badges" | "titles" | "streaks";

/** Every badge and title, who in the group has it, and the ones nobody has yet (blurred). Plus everyone's streaks. */
export function BadgesTab() {
  const { view, data, name } = useGroupContext();
  const [show, setShow] = useState<Show>("badges");

  // Who earned each badge, worked out from match history.
  const earnedBy = useMemo(() => {
    const now = new Date().toISOString();
    const stats = new Stats(data, now);
    const champions = stats.champions();
    const by = new Map<string, string[]>();
    for (const p of view.players) {
      for (const b of new Set(earnedBadges(p.id, stats.data.matches, data.sessions, champions, now).map((x) => x.name))) {
        by.set(b, [...(by.get(b) ?? []), p.id]);
      }
    }
    return by;
  }, [data, view.players]);

  const badges = [...BADGES].sort((x, y) => Number(!earnedBy.has(x.name)) - Number(!earnedBy.has(y.name)));
  const held = (titleName: string) => view.titles.some((t) => t.name === titleName);
  const titles = [...TITLES].sort((x, y) => Number(!held(x.name)) - Number(!held(y.name)));
  const holders = (titleName: string) => view.titles.filter((t) => t.name === titleName);

  const picker = (
    <Segmented<Show>
      label="Show"
      value={show}
      onChange={setShow}
      options={[
        { value: "badges", label: "Badges" },
        { value: "titles", label: "Titles" },
        { value: "streaks", label: "Streaks" },
      ]}
    />
  );
  if (show === "streaks") {
    return (
      <>
        {picker}
        <StreaksList />
      </>
    );
  }

  return (
    <>
      {picker}
      <p className="-mt-2 text-sm text-muted">
        {show === "badges"
          ? `${earnedBy.size} of ${BADGES.length} earned in this group. Badges are kept for good; the app gives them out by itself after every match. Blurred ones nobody here has earned yet.`
          : "Titles have one holder at a time and change hands during the month. Blurred ones nobody holds right now."}
      </p>
      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {show === "badges"
          ? badges.map((b) => {
              const who = earnedBy.get(b.name) ?? [];
              return (
                <BadgeCard
                  key={b.name}
                  {...b}
                  earned={who.length > 0}
                  footer={
                    who.length > 0 && (
                      <span className="text-sm">
                        <span className="text-muted">Earned by </span>
                        <span className="font-semibold">{who.map((id) => (id === view.me ? "you" : name(id))).join(", ")}</span>
                      </span>
                    )
                  }
                />
              );
            })
          : titles.map((t) => {
              const held = holders(t.name);
              return (
                <BadgeCard
                  key={t.name}
                  {...t}
                  earned={held.length > 0}
                  footer={
                    held.length > 0 && (
                      <span className="text-sm">
                        {held.map((h) => (
                          <span key={h.size} className="block">
                            <span className="text-muted">{h.size === 1 ? "1v1" : "2v2"}: </span>
                            <span className="font-semibold">{h.holders.map((id) => (id === view.me ? "you" : name(id))).join(" & ")}</span>
                          </span>
                        ))}
                      </span>
                    )
                  }
                />
              );
            })}
      </ul>
    </>
  );
}

const STREAKS: { key: keyof StreakSet; best: keyof StreakSet; icon: string; label: string }[] = [
  { key: "win", best: "bestWin", icon: "🔥", label: "Wins in a row" },
  { key: "unbeaten", best: "bestUnbeaten", icon: "🛡️", label: "Unbeaten" },
  { key: "weekly", best: "bestWeekly", icon: "📅", label: "Weeks in a row" },
];

/** Everyone's current streaks, longest win run first, with their best ever. */
function StreaksList() {
  const { view, name } = useGroupContext();
  const [size, setSize] = useState<"1v1" | "2v2">("1v1");
  const rows = view.players
    .map((p) => ({ id: p.id, s: view.streaks[p.id]?.[size] }))
    .filter((r): r is { id: string; s: StreakSet } => !!r.s && r.s.bestUnbeaten + r.s.bestWin + r.s.bestWeekly > 0)
    .sort((x, y) => y.s.win - x.s.win || y.s.unbeaten - x.s.unbeaten || y.s.weekly - x.s.weekly || y.s.bestWin - x.s.bestWin);

  return (
    <>
      <p className="-mt-2 text-sm text-muted">
        A streak is a run that is still going. A draw ends a win streak, a loss ends an unbeaten one, and a week with no match ends a weekly one.
        {view.groupWeeklyStreak >= 2 && ` The group has played ${view.groupWeeklyStreak} weeks in a row.`}
      </p>
      <Segmented<"1v1" | "2v2">
        label="Match size"
        value={size}
        onChange={setSize}
        options={[
          { value: "1v1", label: "1v1" },
          { value: "2v2", label: "2v2" },
        ]}
      />
      {rows.length === 0 ? (
        <p className="card p-4 text-sm text-muted">No {size} matches yet. Streaks show up here after the first one.</p>
      ) : (
        <ol className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {rows.map(({ id, s }) => (
            <li key={id} className={`card flex flex-col gap-3 p-4 ${s.win >= 3 ? "border-accent/30" : ""}`}>
              <span className="flex items-center gap-2 font-bold">
                {name(id)}
                {id === view.me && <span className="text-sm font-normal text-muted">(you)</span>}
                {s.win >= 3 && <span className="tag tag-live">On a roll</span>}
              </span>
              <span className="grid grid-cols-3 gap-2">
                {STREAKS.map((k) => (
                  <span key={k.key} className={`flex flex-col items-center rounded-2xl px-1 py-2 text-center ${s[k.key] > 0 ? "bg-accent/10" : "bg-raised"}`}>
                    <span className="text-lg leading-none" aria-hidden>
                      {k.icon}
                    </span>
                    <span className={`text-xl font-black tabular-nums ${s[k.key] > 0 ? "" : "text-muted"}`}>{s[k.key]}</span>
                    <span className="text-[11px] leading-tight text-muted">{k.label}</span>
                    <span className="text-[11px] text-muted">best {s[k.best]}</span>
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
