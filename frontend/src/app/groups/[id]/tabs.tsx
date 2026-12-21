"use client";

import { useState } from "react";
import type { Group } from "@/lib/api";

type Send = (path: string, method: string, body?: unknown) => Promise<boolean>;
type Props = { group: Group; send: Send; busy: boolean };

const names = (group: Group, ids: string[]) =>
  ids.map((id) => group.players.find((p) => p.id === id)?.name ?? "?").join(" & ");

export function Tonight({ group, send, busy }: Props) {
  const [present, setPresent] = useState<string[]>(group.session?.present ?? []);
  const [mode, setMode] = useState(group.session?.mode ?? "fair");
  const [size, setSize] = useState(group.session?.size ?? 1);
  const { session, suggestion } = group;

  const save = (next: { present?: string[]; mode?: string; size?: number }) =>
    send("/session", "PUT", { present, mode, size, ...next });

  function toggle(id: string) {
    const next = present.includes(id) ? present.filter((p) => p !== id) : [...present, id];
    setPresent(next);
    if (session) save({ present: next });
  }

  return (
    <div className="flex flex-col gap-4">
      {session && (suggestion ? (
        <NextMatch key={`${group.matches.length}-${suggestion.sideA}-${suggestion.sideB}`} group={group} send={send} busy={busy} />
      ) : (
        <p className="card">Tick at least {session.size * 2} players to get a match.</p>
      ))}

      <section className="flex flex-col gap-2">
        <h2 className="heading">Who is here?</h2>
        {group.players.length === 0 && <p className="opacity-60">Add players in the Players tab first.</p>}
        {group.players.map((p) => (
          <label key={p.id} className="card flex cursor-pointer items-center gap-3 !py-3 has-checked:border-accent has-checked:bg-accent/10">
            <input type="checkbox" className="size-5 accent-accent" checked={present.includes(p.id)} onChange={() => toggle(p.id)} />
            {p.name}
          </label>
        ))}
      </section>

      <div className="grid grid-cols-2 gap-2">
        <select className="field" value={mode} onChange={(e) => { const value = e.target.value as "fair" | "winner"; setMode(value); if (session) save({ mode: value }); }}>
          <option value="fair">Fair rotation</option>
          <option value="winner">Winner stays on</option>
        </select>
        <select className="field" value={size} onChange={(e) => { const value = Number(e.target.value) as 1 | 2; setSize(value); if (session) save({ size: value }); }}>
          <option value={1}>1v1</option>
          <option value={2}>2v2</option>
        </select>
      </div>

      {session ? (
        <button className="card" disabled={busy} onClick={() => send("/session", "DELETE")}>End session</button>
      ) : (
        <button className="button" disabled={busy || present.length < size * 2} onClick={() => save({})}>Start session</button>
      )}
    </div>
  );
}

function NextMatch({ group, send, busy }: Props) {
  const suggestion = group.suggestion!;
  const [sideA, setSideA] = useState(suggestion.sideA);
  const [sideB, setSideB] = useState(suggestion.sideB);
  const [goalsA, setGoalsA] = useState(0);
  const [goalsB, setGoalsB] = useState(0);
  const [clubA, setClubA] = useState("");
  const [clubB, setClubB] = useState("");
  const [halfLength, setHalfLength] = useState(group.matches.at(-1)?.halfLength ?? 4);

  const picker = (side: string[], set: (ids: string[]) => void) =>
    side.map((id, i) => (
      <select key={i} className="field" value={id} onChange={(e) => set(side.map((s, j) => (j === i ? e.target.value : s)))}>
        {group.players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    ));

  return (
    <form
      className="card flex flex-col gap-3 !border-accent/40"
      onSubmit={(e) => {
        e.preventDefault();
        send("/matches", "POST", { sideA, sideB, goalsA, goalsB, clubA, clubB, halfLength });
      }}
    >
      <p className="heading text-center">Up next</p>
      <h2 className="text-center text-2xl font-black italic">{names(group, suggestion.sideA)} v {names(group, suggestion.sideB)}</h2>
      <p className="text-center text-sm opacity-60">{suggestion.reason}</p>
      <div className="grid grid-cols-2 gap-3">
        {[
          { side: sideA, set: setSideA, goals: goalsA, setGoals: setGoalsA, club: clubA, setClub: setClubA, label: "Side A" },
          { side: sideB, set: setSideB, goals: goalsB, setGoals: setGoalsB, club: clubB, setClub: setClubB, label: "Side B" },
        ].map((s) => (
          <fieldset key={s.label} className="flex min-w-0 flex-col gap-2">
            <legend className="text-sm opacity-60">{s.label}</legend>
            {picker(s.side, s.set)}
            <input className="field" placeholder="Club" value={s.club} onChange={(e) => s.setClub(e.target.value)} />
            <div className="flex items-center justify-between rounded-xl bg-background p-1">
              <button type="button" aria-label={`${s.label}: remove a goal`} className="size-11 text-2xl disabled:opacity-30" disabled={s.goals === 0} onClick={() => s.setGoals(s.goals - 1)}>−</button>
              <output aria-label={`${s.label} goals`} className="font-mono text-4xl font-bold text-accent">{s.goals}</output>
              <button type="button" aria-label={`${s.label}: add a goal`} className="size-11 text-2xl disabled:opacity-30" disabled={s.goals === 99} onClick={() => s.setGoals(s.goals + 1)}>+</button>
            </div>
          </fieldset>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm">
        Half length
        <select className="field" value={halfLength} onChange={(e) => setHalfLength(Number(e.target.value))}>
          {[3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} minutes</option>)}
        </select>
      </label>
      <button className="button" disabled={busy}>Save result</button>
    </form>
  );
}

export function Table({ group }: { group: Group }) {
  const [size, setSize] = useState<"1v1" | "2v2">("1v1");
  const [view, setView] = useState<"rating" | "points">("rating");
  const diff = (n: number) => (n > 0 ? "+" : "") + Number(n.toFixed(1));

  const rows = group.tables[size].filter((r) => r.played > 0);
  if (view === "points") rows.sort((a, b) => b.goalPoints - a.goalPoints || b.adjustedDiff - a.adjustedDiff || b.won - a.won);
  // The rating table only ranks players with 3 or more matches.
  const ranked = view === "rating" ? rows.filter((r) => r.played >= 3) : rows;
  const unranked = rows.filter((r) => !ranked.includes(r));

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <select className="field" value={size} onChange={(e) => setSize(e.target.value as "1v1" | "2v2")}>
          <option value="1v1">1v1</option>
          <option value="2v2">2v2</option>
        </select>
        <select className="field" value={view} onChange={(e) => setView(e.target.value as "rating" | "points")}>
          <option value="rating">Rating</option>
          <option value="points">Goal Points</option>
        </select>
      </div>
      {rows.length === 0 ? (
        <p className="opacity-60">No {size} matches yet.</p>
      ) : (
        <div className="card overflow-x-auto !p-3">
          <table className="w-full text-right text-sm">
            <thead className="opacity-60">
              <tr>
                <th className="text-left">Player</th>
                <th>{view === "rating" ? "Rating" : "Points"}</th>
                <th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th>
              </tr>
            </thead>
            <tbody>
              {[...ranked, ...unranked].map((r) => (
                <tr key={r.playerId} className={`border-t border-foreground/10 ${ranked[0] === r ? "text-gold" : ""}`}>
                  <td className="py-2 text-left">{ranked[0] === r ? "🏆" : ranked.includes(r) ? `${ranked.indexOf(r) + 1}.` : "–"} {names(group, [r.playerId])}</td>
                  <td className="font-bold text-accent">{view === "rating" ? Math.round(r.rating) : Number(r.goalPoints.toFixed(1))}</td>
                  <td>{r.played}</td><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td>
                  <td>{r.goalsFor}</td><td>{r.goalsAgainst}</td><td>{diff(r.adjustedDiff)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function Matches({ group, send, busy }: Props) {
  if (group.matches.length === 0) return <p className="opacity-60">No matches yet.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {[...group.matches].reverse().map((m) => (
        <li key={m.id} className="card flex flex-col gap-1">
          <p className="text-center text-lg font-bold">{names(group, m.sideA)} {m.goalsA} - {m.goalsB} {names(group, m.sideB)}</p>
          <p className="flex justify-between text-sm opacity-60">
            <span>
              {[m.clubA, m.clubB].some(Boolean) && `${m.clubA || "?"} v ${m.clubB || "?"} · `}
              {m.halfLength} min · {new Date(m.playedAt).toLocaleDateString()}
            </span>
            <button disabled={busy} onClick={() => confirm("Delete this match?") && send(`/matches/${m.id}`, "DELETE")}>Delete</button>
          </p>
        </li>
      ))}
    </ul>
  );
}

export function Players({ group, send, busy }: Props) {
  const [name, setName] = useState("");
  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await send("/players", "POST", { name })) setName("");
        }}
      >
        <input className="field" placeholder="Player name" value={name} onChange={(e) => setName(e.target.value)} required />
        <button className="button" disabled={busy}>Add</button>
      </form>
      <ul className="flex flex-col gap-2">
        {group.players.map((p) => <li key={p.id} className="card !py-2">{p.name}</li>)}
      </ul>
    </div>
  );
}
