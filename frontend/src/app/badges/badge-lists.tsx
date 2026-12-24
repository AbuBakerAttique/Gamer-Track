"use client";

import { useEffect, useState } from "react";
import { BadgeCard } from "@/components/badge-card";
import { useAuth } from "@/lib/auth";
import { BADGES, TITLES } from "@/lib/game/badge-info";
import { earnedBadges } from "@/lib/game/badges";
import { groupView, Stats } from "@/lib/game/views";
import { db } from "@/lib/supabase";

/** For each badge or title name: the groups the signed-in player has it in. */
type Won = { badges: Map<string, string[]>; titles: Map<string, string[]> };

/** The badges and titles the signed-in player has, across all their groups. Null while loading or signed out. */
function useWon(userId: string | null): Won | null {
  const [won, setWon] = useState<Won | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    (async () => {
      const ids = await db().myGroupIds(userId);
      const groups = await Promise.all(ids.map((id) => db().group(id, userId)));
      const now = new Date().toISOString();
      const result: Won = { badges: new Map(), titles: new Map() };
      const add = (map: Map<string, string[]>, name: string, group: string) => {
        const list = map.get(name) ?? [];
        if (!list.includes(group)) map.set(name, [...list, group]);
      };
      for (const data of groups) {
        if (!data) continue;
        const me = data.players.find((p) => p.userId === userId && !p.removedAt);
        if (!me) continue;
        const stats = new Stats(data, now);
        for (const b of earnedBadges(me.id, stats.data.matches, data.sessions, stats.champions(), now)) add(result.badges, b.name, data.group.name);
        for (const t of groupView(data, userId, new Map(), now).titles) if (t.holders.includes(me.id)) add(result.titles, t.name, data.group.name);
      }
      if (live) setWon(result);
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [userId]);
  return userId ? won : null;
}

const wonIn = (groups: string[] | undefined) =>
  groups?.length ? (
    <span className="text-sm">
      <span className="text-muted">Won in </span>
      <span className="font-semibold">{groups.join(", ")}</span>
    </span>
  ) : undefined;

/**
 * Every badge and title. Signed in: the ones you have won come first and are lit, the rest are
 * blurred (their names stay readable). Signed out, or still loading: all shown plainly.
 */
export function BadgeLists() {
  const { userId } = useAuth();
  const won = useWon(userId);
  const has = (map: Map<string, string[]> | undefined, name: string) => !won || (map?.has(name) ?? false);
  const badges = won ? [...BADGES].sort((x, y) => Number(!won.badges.has(x.name)) - Number(!won.badges.has(y.name))) : BADGES;
  const titles = won ? [...TITLES].sort((x, y) => Number(!won.titles.has(x.name)) - Number(!won.titles.has(y.name))) : TITLES;

  return (
    <>
      <section id="badges" className="flex scroll-mt-4 flex-col gap-4">
        <h2 className="display text-3xl">Every badge</h2>
        <p className="-mt-2 text-sm text-muted">
          {won
            ? `You have won ${won.badges.size} of ${BADGES.length}, across your groups. Blurred ones you haven't won yet. `
            : ""}
          Once earned, a badge is kept for good. Football matches only, 1v1 and 2v2.
        </p>
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {badges.map((b) => (
            <BadgeCard key={b.name} {...b} earned={has(won?.badges, b.name)} footer={wonIn(won?.badges.get(b.name))} />
          ))}
        </ul>
      </section>

      <section id="titles" className="flex scroll-mt-4 flex-col gap-4">
        <h2 className="display mt-4 text-3xl">Titles</h2>
        <p className="-mt-2 text-sm text-muted">
          {won ? `You hold ${won.titles.size} of ${TITLES.length} right now. ` : ""}A title has one holder at a time (1v1 and 2v2 separately) and changes
          hands during the month. Nobody gives titles out by hand, not even an admin.
        </p>
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {titles.map((t) => (
            <BadgeCard key={t.name} {...t} earned={has(won?.titles, t.name)} footer={wonIn(won?.titles.get(t.name))} />
          ))}
        </ul>
      </section>
    </>
  );
}
