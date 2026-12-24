"use client";

import { createContext, useContext } from "react";
import { Icon } from "@/components/ui";
import type { GroupData, GroupView, Profile, Size, Title } from "@/lib/game/types";

export type Group = {
  view: GroupView;
  data: GroupData;
  profiles: Map<string, Profile>;
  userId: string;
  admin: boolean;
  reload: () => Promise<void>;
  name: (playerId: string) => string;
};

export const GroupContext = createContext<Group | null>(null);

export function useGroupContext(): Group {
  const g = useContext(GroupContext);
  if (!g) throw new Error("useGroupContext outside the group screen");
  return g;
}

export const sizeKey = (size: Size) => (size === 1 ? "1v1" : "2v2");

/** Titles held by a player in one table, for chips next to the name. */
export const titlesOf = (titles: Title[], playerId: string, size?: Size) =>
  titles.filter((t) => t.holders.includes(playerId) && (size === undefined || t.size === size));

/** A small chip for a streak of 3 or more: win streak first, otherwise unbeaten. */
export function StreakChip({ playerId, size }: { playerId: string; size: Size }) {
  const { view } = useGroupContext();
  const s = view.streaks[playerId]?.[sizeKey(size)];
  if (!s) return null;
  if (s.win >= 3) return <span className="tag tag-live tag-plain">{s.win} wins</span>;
  if (s.unbeaten >= 3) return <span className="tag">{s.unbeaten} unbeaten</span>;
  return null;
}

export function TitleChips({ playerId, size, max = 2 }: { playerId: string; size?: Size; max?: number }) {
  const { view } = useGroupContext();
  const held = titlesOf(view.titles, playerId, size).slice(0, max);
  return (
    <>
      {held.map((t) => (
        <span key={`${t.name}-${t.size}`} className={t.name === "Champion" ? "tag tag-gold" : t.name === "Wooden Spoon" ? "tag text-muted" : "tag"}>
          {t.name === "Champion" && <Icon name="star" size={10} />}
          {t.name}
        </span>
      ))}
    </>
  );
}
