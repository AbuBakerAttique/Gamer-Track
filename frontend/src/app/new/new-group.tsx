"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { SignedIn } from "@/components/signed-in";
import { ErrorNote, Icon, Screen, TopBar, useAction } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { GameFormat } from "@/lib/game/card-games";
import { GAME_LIST, gameEmoji } from "@/lib/game/game-list";
import { db } from "@/lib/supabase";

export default function NewGroup() {
  return <SignedIn>{() => <Form />}</SignedIn>;
}

/** Create a group and type the players in as guests. No accounts needed for them. */
function Form() {
  const { profile } = useAuth();
  const router = useRouter();
  const [name, setName] = useState("");
  const [guests, setGuests] = useState<string[]>([""]);
  /** Other games to add with the group, besides football. */
  const [games, setGames] = useState<{ name: string; format: GameFormat }[]>([]);
  const [other, setOther] = useState("");
  const { busy, error, run } = useAction();
  const created = useRef(false);

  const picked = (n: string) => games.some((g) => g.name.toLowerCase() === n.trim().toLowerCase());
  const toggleGame = (n: string, format: GameFormat) =>
    setGames((list) => (picked(n) ? list.filter((g) => g.name.toLowerCase() !== n.toLowerCase()) : [...list, { name: n.trim(), format }]));
  const addOther = () => {
    if (other.trim() && !picked(other)) toggleGame(other, "ffa");
    setOther("");
  };
  const custom = games.filter((g) => !GAME_LIST.some((group) => group.games.some((p) => p.name.toLowerCase() === g.name.toLowerCase())));

  const setGuest = (i: number, value: string) => {
    const next = guests.map((g, j) => (j === i ? value : g));
    // Always keep one empty row at the end to type into.
    if (next[next.length - 1].trim()) next.push("");
    setGuests(next);
  };

  return (
    <Screen>
      <TopBar back="/?all=1" title="New group" />
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          // Once the group exists, a second submit before the page moves on must not make another (#19).
          if (created.current) return;
          run(async () => {
            const id = await db().createGroup(name, guests.map((g) => g.trim()).filter(Boolean));
            created.current = true;
            // The group exists now; a game that fails to add can still be added in Settings.
            for (const g of games) await db().addGame(id, g.name, g.format).catch(() => {});
            router.replace(`/groups/${id}?tab=tonight`);
          });
        }}
      >
        <label className="flex flex-col gap-2">
          <span className="label">Group name</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Hostel 4B" maxLength={40} required autoFocus />
        </label>

        <fieldset className="flex flex-col gap-2">
          <legend className="label mb-2">Players: just type a name, no account needed</legend>
          <div className="flex min-h-11 items-center justify-between rounded-2xl bg-surface px-4">
            <span className="font-semibold">{profile?.username} (you)</span>
            <span className="tag tag-gold">Admin</span>
          </div>
          {guests.map((g, i) => (
            <input
              key={i}
              className="field"
              value={g}
              onChange={(e) => setGuest(i, e.target.value)}
              placeholder={i === guests.length - 1 ? "+ Add a name" : ""}
              maxLength={40}
              aria-label={`Player ${i + 2}`}
            />
          ))}
          <p className="text-xs text-muted">Friends can claim their name later with the invite link.</p>
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className="label mb-2">What do you play? Tap to add</legend>
          <div className="flex flex-wrap gap-2">
            <span className="tag tag-live min-h-10 px-4 text-sm normal-case tracking-normal" aria-label="FIFA / EA FC, always included">
              ⚽ FIFA / EA FC
              <Icon name="check" size={14} />
            </span>
          </div>
          {GAME_LIST.map((group) => (
            <div key={group.group} className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-muted">{group.group}</span>
              <div className="flex flex-wrap gap-2">
                {group.games.map((g) => {
                  const on = picked(g.name);
                  return (
                    <button
                      key={g.name}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleGame(g.name, g.format)}
                      className={`tag min-h-10 px-4 text-sm normal-case tracking-normal transition ${on ? "border-accent bg-accent text-white" : "bg-surface"}`}
                    >
                      {g.emoji} {g.name}
                      {on && <Icon name="check" size={14} />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {custom.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {custom.map((g) => (
                <button key={g.name} type="button" aria-pressed onClick={() => toggleGame(g.name, g.format)} className="tag min-h-10 border-accent bg-accent px-4 text-sm normal-case tracking-normal text-white">
                  {gameEmoji(g.name)} {g.name}
                  <Icon name="close" size={14} />
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <input
              className="field"
              value={other}
              onChange={(e) => setOther(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addOther();
                }
              }}
              placeholder="Something else? Type its name"
              maxLength={30}
              aria-label="Another game"
            />
            <button type="button" className="btn shrink-0" disabled={!other.trim()} onClick={addOther}>
              <Icon name="plus" size={18} />
              Add
            </button>
          </div>
          <p className="text-xs text-muted">
            {games.length ? `${games.length} more ${games.length === 1 ? "game" : "games"}, each with its own table.` : "Football only for now."} You can change this later in Settings.
          </p>
        </fieldset>

        {error && <ErrorNote message={error} />}
        <button className="btn-primary" disabled={busy || !name.trim()}>
          Create group
          <Icon name="arrow" />
        </button>
      </form>
    </Screen>
  );
}
