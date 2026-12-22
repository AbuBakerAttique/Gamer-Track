"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Confirm, ErrorNote, Icon, useAction } from "@/components/ui";
import type { Friend } from "@/lib/data";
import { earnedBadges } from "@/lib/game/badges";
import { Stats } from "@/lib/game/views";
import { db } from "@/lib/supabase";
import { StreakChip, TitleChips, useGroupContext } from "./context";

/** Everyone in the group. Tap a player for their stats and your head-to-head. */
export function PlayersTab() {
  const { view, admin, data } = useGroupContext();
  // Each player's earned badges, worked out from match history like everything else.
  const badges = useMemo(() => {
    const now = new Date().toISOString();
    const stats = new Stats(data, now);
    const champions = stats.champions();
    return new Map(view.players.map((p) => [p.id, earnedBadges(p.id, stats.data.matches, data.sessions, champions, now)]));
  }, [data, view.players]);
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
                  <PlayerBadges list={badges.get(p.id) ?? []} />
                </span>
                <span className="font-bold tabular-nums">{r && r.played > 0 ? Math.round(r.rating) : "–"}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <AddFriends admin={admin} />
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

/** Up to three earned badges on a player's card; the rest are on their page. */
function PlayerBadges({ list }: { list: { name: string }[] }) {
  if (!list.length) return <span className="text-xs text-muted">No badges yet</span>;
  const names = [...new Set(list.map((b) => b.name))];
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1">
      <span aria-hidden>🏅</span>
      {names.slice(0, 3).map((n) => (
        <span key={n} className="tag tag-live">
          {n}
        </span>
      ))}
      {names.length > 3 && <span className="text-xs text-muted">+{names.length - 3} more</span>}
    </span>
  );
}

/** How to get friends into the group: search real players first, a guest name only on purpose. */
function AddFriends({ admin }: { admin: boolean }) {
  const { view } = useGroupContext();
  return (
    <section className="card flex flex-col gap-3 p-5">
      <h2 className="text-lg font-bold">Add a friend</h2>
      {admin ? (
        <>
          <FindPlayer />
          <div className="flex flex-col gap-2 border-t border-foreground/10 pt-3 sm:flex-row sm:items-center">
            <p className="flex-1 text-sm text-muted">Not on GameNight yet? Send the invite link or show the group&apos;s QR code. They join after signing up.</p>
            <Link href={`/groups/${view.id}/invite`} className="btn shrink-0">
              <Icon name="qr" size={18} />
              Invite link and QR
            </Link>
          </div>
        </>
      ) : (
        <p className="text-sm text-muted">Ask a group admin to add you friends, or for the invite link. Admins have a &quot;QR invite&quot; button at the top of the group.</p>
      )}
    </section>
  );
}

/**
 * Type a username. Friends can be added straight away; other players get a friend request first.
 * When nobody has that username, adding a guest (a name with no account) is a separate, clear choice.
 */
function FindPlayer() {
  const { view, reload } = useGroupContext();
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ query: string; names: string[] } | null>(null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [message, setMessage] = useState("");
  const { busy, error, run } = useAction();
  const query = text.trim().toLowerCase();
  const inGroup = new Set(view.players.filter((p) => p.username).map((p) => p.username));

  const loadFriends = useCallback(() => db().myFriends().then(setFriends, () => {}), []);
  useEffect(() => {
    loadFriends();
  }, [loadFriends]);

  // Search usernames as you type, from 2 letters.
  useEffect(() => {
    if (query.length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      db()
        .searchUsernames(query)
        .then((names) => live && setFound({ query, names }), () => live && setFound({ query, names: [] }));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query]);

  const results = found && found.query === query && query.length >= 2 ? found.names : null;
  const statusOf = (u: string) => friends.find((f) => f.username === u)?.status;
  const done = (text: string) => {
    setMessage(text);
    setText("");
    setFound(null);
  };

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1">
        <span className="text-sm text-muted">Search by username</span>
        <input
          className="field"
          value={text}
          onChange={(e) => {
            setText(e.target.value.replace(/^@/, ""));
            setMessage("");
          }}
          placeholder="e.g. ali_4b"
          autoCapitalize="none"
          autoComplete="off"
          maxLength={40}
        />
      </label>

      {results && (
        <ul className="flex flex-col gap-1" aria-label="Players found">
          {results.map((u) => {
            const status = statusOf(u);
            return (
              <li key={u} className="flex min-h-12 items-center gap-3 rounded-2xl bg-raised px-4">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">@{u}</span>
                  <span className="text-xs text-muted">
                    {inGroup.has(u) ? "Already in this group" : status === "friend" ? "Your friend" : status === "sent" ? "Friend request sent" : status === "received" ? "Wants to be your friend" : "Has an account"}
                  </span>
                </span>
                {inGroup.has(u) ? null : status === "friend" ? (
                  <button
                    className="btn-primary min-h-9 px-4 text-sm"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await db().addFriendToGroup(view.id, u);
                        await reload();
                        done(`@${u} is in the group now.`);
                      })
                    }
                  >
                    Add to group
                  </button>
                ) : status === "sent" ? null : (
                  <button
                    className="btn min-h-9 px-4 text-sm"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        const result = await db().sendFriendRequest(u);
                        await loadFriends();
                        setMessage(result === "accepted" ? `You and @${u} are friends now. Tap Add to group.` : `Friend request sent to @${u}. Add them here once they accept.`);
                      })
                    }
                  >
                    {status === "received" ? "Accept friend" : "Add friend"}
                  </button>
                )}
              </li>
            );
          })}
          {results.length === 0 && (
            <li className="flex flex-col gap-2 rounded-2xl border border-dashed border-foreground/20 p-4">
              <span className="text-sm">
                Nobody on GameNight has a username starting <span className="font-semibold">&quot;{query}&quot;</span>.
              </span>
              <AddGuest name={text.trim()} onAdded={(name) => done(`${name} was added as a guest.`)} />
            </li>
          )}
        </ul>
      )}
      {message && <p className="text-sm font-semibold text-gain">{message}</p>}
      {error && <ErrorNote message={error} />}
    </div>
  );
}

/** A guest is only a name typed into the group, with no account. They can claim it later. */
function AddGuest({ name, onAdded }: { name: string; onAdded: (name: string) => void }) {
  const { view, reload } = useGroupContext();
  const { busy, error, run } = useAction();
  return (
    <>
      <button
        className="btn self-start text-sm"
        disabled={busy || !name}
        onClick={() =>
          run(async () => {
            await db().addPlayer(view.id, name);
            await reload();
            onAdded(name);
          })
        }
      >
        <Icon name="plus" size={16} />
        Add &quot;{name}&quot; as a guest instead
      </button>
      <span className="text-xs text-muted">A guest is just a name, with no account. If they sign up later, they can claim it with the invite link.</span>
      {error && <ErrorNote message={error} />}
    </>
  );
}
