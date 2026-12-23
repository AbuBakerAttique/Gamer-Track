"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { globalTable, PROVISIONAL_UNTIL, type GlobalRow } from "@/lib/game/global";
import { db } from "@/lib/supabase";

type Rank = { publicProfile: boolean; row: GlobalRow | null; place: number | null; ranked: number };

/** Home page: your place in the global table. Tapping it opens the table at your row. */
export function GlobalRank() {
  const { profile } = useAuth();
  const [rank, setRank] = useState<Rank | null>(null);
  const username = profile?.username;

  useEffect(() => {
    if (!username) return;
    let live = true;
    Promise.all([db().myGlobal(), db().globalData()])
      .then(([me, data]) => {
        const rows = globalTable(data);
        const i = rows.findIndex((r) => r.username === username);
        const row = i >= 0 ? rows[i] : null;
        if (live) setRank({ publicProfile: me.publicProfile, row, place: row && !row.provisional ? i + 1 : null, ranked: rows.filter((r) => !r.provisional).length });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [username]);

  if (!rank) return null;
  const { row, place } = rank;

  return (
    <Link href={rank.publicProfile && row ? "/global#me" : "/global"} className="card flex items-center gap-4 p-4 transition active:scale-[0.99]">
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/10 text-accent">
        <Icon name="globe" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="label">Global ranking</span>
        {!rank.publicProfile || !row ? (
          <>
            <span className="font-bold">Not on the global table yet</span>
            <span className="text-sm text-muted">Turn on your public profile to get a world ranking.</span>
          </>
        ) : place ? (
          <>
            <span className="text-lg font-black tracking-tight">
              #{place} <span className="text-sm font-semibold text-muted">of {rank.ranked} in the world</span>
            </span>
            <span className="text-sm text-muted tabular-nums">
              Rating {row.rating} · {row.won}-{row.drawn}-{row.lost} · {row.points} pts
            </span>
          </>
        ) : (
          <>
            <span className="font-bold">No place yet</span>
            <span className="text-sm text-muted">
              {row.played} of {PROVISIONAL_UNTIL} matches played. Play {PROVISIONAL_UNTIL - row.played} more to get a place.
            </span>
          </>
        )}
      </span>
      <Icon name="arrow" className="text-muted" />
    </Link>
  );
}
