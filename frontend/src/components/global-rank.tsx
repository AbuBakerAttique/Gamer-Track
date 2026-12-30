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
    <section className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="label">Global ranking</h2>
        <Link href="/rules" className="-my-3 py-3 text-sm font-semibold text-muted underline decoration-white/40 underline-offset-4 transition hover:text-foreground">
          How points work
        </Link>
      </div>
      <Link href={rank.publicProfile && row ? "/global#me" : "/global"} className="card flex items-center gap-4 p-4 transition active:scale-[0.99]">
        <Icon name="globe" size={28} className="shrink-0" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          {!rank.publicProfile || !row ? (
            <>
              <span className="font-bold">Not on the global table yet</span>
              <span className="text-sm text-muted">Join the global table to get a world ranking.</span>
            </>
          ) : place ? (
            <>
              <span className="text-lg font-bold tracking-tight">
                #{place} <span className="text-sm font-semibold text-muted">of {rank.ranked} in the world</span>
              </span>
              <span className="text-sm text-muted tabular-nums">
                Rating {row.rating} · {row.won}-{row.drawn}-{row.lost} · {row.points} pts
              </span>
            </>
          ) : (
            <>
              <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-bold">No place yet</span>
                <span className="text-sm text-muted tabular-nums">
                  {row.played} of {PROVISIONAL_UNTIL} matches
                </span>
              </span>
              {/* How far to a place; the text above says the same. */}
              <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white/15">
                <span className="block h-full min-w-1.5 rounded-full bg-accent" style={{ width: `${(100 * row.played) / PROVISIONAL_UNTIL}%` }} />
              </span>
            </>
          )}
        </span>
        <Icon name="arrow" className="shrink-0 text-muted" />
      </Link>
    </section>
  );
}
