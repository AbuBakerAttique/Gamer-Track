"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Confirm, ErrorNote, Icon, useAction } from "@/components/ui";
import { db } from "@/lib/supabase";
import { StreakChip, TitleChips, useGroupContext } from "./context";

/** Everyone in the group. Tap a player for their stats and your head-to-head. */
export function PlayersTab() {
  const { view, admin } = useGroupContext();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const ratings = new Map([...view.tables.season["1v1"].ranked, ...view.tables.season["1v1"].unranked].map((r) => [r.playerId, r]));
  const players = [...view.players].sort((a, b) => (ratings.get(b.id)?.rating ?? 0) - (ratings.get(a.id)?.rating ?? 0));

  return (
    <>
      <ul className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
        {players.map((p) => {
          const r = ratings.get(p.id);
          return (
            <li key={p.id}>
              <Link href={`/groups/${view.id}/players/${p.id}`} className="card flex min-h-14 items-center gap-3 p-3 transition active:scale-[0.99]">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-raised font-black uppercase">{p.name[0]}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex flex-wrap items-center gap-1">
                    <span className="font-semibold">{p.name}</span>
                    {p.id === view.me && <span className="text-muted">(you)</span>}
                    {p.role === "admin" && <span className="tag">Admin</span>}
                    <TitleChips playerId={p.id} />
                    <StreakChip playerId={p.id} size={1} />
                  </span>
                  <span className="text-xs text-muted">
                    {p.guest ? "guest" : `@${p.username}`}
                    {p.matches === 0 && " · no matches yet"}
                  </span>
                </span>
                <span className="font-bold tabular-nums">{r && r.played > 0 ? Math.round(r.rating) : "–"}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {admin && <AddGuest />}
      <button className="btn-quiet self-center text-danger" onClick={() => setLeaving(true)}>
        Leave group
      </button>
      <Confirm
        open={leaving}
        title="Leave this group?"
        body="Your matches stay in the group under your name, as a guest. You can come back with the invite link."
        action="Leave"
        onClose={() => setLeaving(false)}
        onConfirm={async () => {
          await db().leaveGroup(view.id);
          router.replace("/?all=1");
        }}
      />
    </>
  );
}

function AddGuest() {
  const { view, reload } = useGroupContext();
  const [name, setName] = useState("");
  const { busy, error, run } = useAction();
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await db().addPlayer(view.id, name);
          setName("");
          await reload();
        });
      }}
    >
      <div className="flex gap-2">
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Add a guest by name" maxLength={40} />
        <button className="btn shrink-0" disabled={busy || !name.trim()} aria-label="Add player">
          <Icon name="plus" />
        </button>
      </div>
      {error && <ErrorNote message={error} />}
    </form>
  );
}
