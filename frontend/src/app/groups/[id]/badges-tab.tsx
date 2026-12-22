"use client";

import { useMemo, useState } from "react";
import { BadgeCard } from "@/components/badge-card";
import { Segmented } from "@/components/ui";
import { BADGES, TITLES } from "@/lib/game/badge-info";
import { earnedBadges } from "@/lib/game/badges";
import { Stats } from "@/lib/game/views";
import { useGroupContext } from "./context";

/** Every badge and title, who in the group has it, and the ones nobody has yet (blurred). */
export function BadgesTab() {
  const { view, data, name } = useGroupContext();
  const [show, setShow] = useState<"badges" | "titles">("badges");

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

  return (
    <>
      <Segmented<"badges" | "titles">
        label="Show"
        value={show}
        onChange={setShow}
        options={[
          { value: "badges", label: `Badges · ${earnedBy.size}/${BADGES.length}` },
          { value: "titles", label: "Titles" },
        ]}
      />
      <p className="-mt-2 text-sm text-muted">
        {show === "badges"
          ? "Badges are kept for good. The app gives them out by itself after every match. Blurred ones nobody here has earned yet."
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
