"use client";

import { useState } from "react";
import { Confirm, ErrorNote, Icon, Segmented, Sheet, useAction } from "@/components/ui";
import { plural } from "@/lib/format";
import {
  bracket,
  justWon,
  MAX_PLAYERS,
  MIN_PLAYERS,
  openTournament,
  roundName,
  roundsFor,
  seedPlayers,
  type BracketMatch,
  type Tournament,
} from "@/lib/game/tournament";
import type { Side } from "@/lib/game/types";
import { db } from "@/lib/supabase";
import { useGroupContext } from "./context";
import { Stepper } from "./match-form";

/** Tournament night on the Tonight tab: start one, follow the bracket, enter results, see the champion. */
export function TournamentSection() {
  const { data, admin } = useGroupContext();
  const open = openTournament(data.tournaments);
  const won = open ? null : justWon(data.tournaments, new Date().toISOString());
  if (open) return <Live t={open} />;
  if (won) return <Champion t={won} />;
  return admin ? <StartCard /> : null;
}

function Live({ t }: { t: Tournament }) {
  const { data, name, admin, view, reload } = useGroupContext();
  const b = bracket(t, data.matches);
  const rounds = b.rounds.length;
  const [entering, setEntering] = useState<BracketMatch | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const me = view.me;
  const canEnter = (m: BracketMatch) => admin || m.a === me || m.b === me;

  return (
    <section className="card flex flex-col gap-4 p-5 lg:col-span-2">
      <div className="flex items-center justify-between gap-2">
        <span className="label">🏆 {t.name}</span>
        <span className="tag tag-live">{b.next ? roundName(b.next.round, rounds) : "Knockout"}</span>
      </div>
      {b.next ? (
        <div className="flex flex-col gap-3">
          <h2 className="display text-[clamp(2rem,6vw,2.75rem)]">
            {name(b.next.a!)} <span className="italic text-muted">v</span> <span className="glow text-accent">{name(b.next.b!)}</span>
          </h2>
          <p className="text-sm text-muted">
            {t.halfLength} minute halves · a draw goes to penalties
          </p>
          {canEnter(b.next) && (
            <button className="btn-primary" onClick={() => setEntering(b.next)}>
              Enter result
              <Icon name="arrow" />
            </button>
          )}
        </div>
      ) : (
        <p className="text-muted">Waiting for results.</p>
      )}

      <BracketView t={t} onEnter={(m) => (canEnter(m) ? setEntering(m) : undefined)} />

      {admin && (
        <button className="btn-quiet self-start -ml-3 text-sm text-danger" onClick={() => setCancelling(true)}>
          Cancel tournament
        </button>
      )}
      <ResultSheet t={t} slot={entering} onClose={() => setEntering(null)} />
      <Confirm
        open={cancelling}
        title="Cancel the tournament?"
        body="The bracket stops here. Matches already played stay in the results and ratings."
        action="Cancel tournament"
        onClose={() => setCancelling(false)}
        onConfirm={async () => {
          await db().cancelTournament(t.id);
          await reload();
        }}
      />
    </section>
  );
}

function Champion({ t }: { t: Tournament }) {
  const { data, name, admin } = useGroupContext();
  const b = bracket(t, data.matches);
  const final = b.rounds[b.rounds.length - 1][0];
  const [starting, setStarting] = useState(false);
  return (
    <section className="card flex flex-col gap-4 p-5 lg:col-span-2">
      <span className="tag tag-gold self-start">Champion</span>
      <h2 className="display text-[clamp(2rem,6vw,2.75rem)]">
        🏆 <span className="glow">{name(b.champion!)}</span> wins {t.name}
      </h2>
      {final.match && (
        <p className="text-sm text-muted">
          Final: {name(final.match.sideA[0])} {final.match.goalsA}–{final.match.goalsB} {name(final.match.sideB[0])}
          {final.match.penaltyWinner && " (on penalties)"}
        </p>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-semibold">See the bracket</summary>
        <div className="pt-3">
          <BracketView t={t} />
        </div>
      </details>
      {admin && (
        <button className="btn self-start" onClick={() => setStarting(true)}>
          Start another tournament
        </button>
      )}
      <StartSheet open={starting} onClose={() => setStarting(false)} />
    </section>
  );
}

function StartCard() {
  const [open, setOpen] = useState(false);
  return (
    <section className="card flex items-center gap-4 p-5 lg:col-span-2">
      <span className="text-3xl" aria-hidden>
        🏆
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <h2 className="font-bold">Tournament night</h2>
        <p className="text-sm text-muted">A knockout for tonight. Results count for the table as usual.</p>
      </div>
      <button className="btn shrink-0" onClick={() => setOpen(true)}>
        Start
      </button>
      <StartSheet open={open} onClose={() => setOpen(false)} />
    </section>
  );
}

function StartSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Start a tournament">
      <StartForm onDone={onClose} />
    </Sheet>
  );
}

function StartForm({ onDone }: { onDone: () => void }) {
  const { view, reload } = useGroupContext();
  const active = view.players.filter((p) => !p.removed);
  const here = view.session?.present.filter((id) => active.some((p) => p.id === id)) ?? [];
  const [picked, setPicked] = useState<string[]>(here.length >= MIN_PLAYERS ? here : active.map((p) => p.id));
  const [tournamentName, setName] = useState("Tournament night");
  const [how, setHow] = useState<"rating" | "random">("rating");
  const [half, setHalf] = useState(view.defaultHalfLength);
  const { busy, error, run } = useAction();
  const table = view.tables.season["1v1"];
  const ratings = new Map([...table.ranked, ...table.unranked].map((r) => [r.playerId, r.rating]));
  const n = picked.length;
  const rounds = roundsFor(n);
  const byes = 2 ** rounds - n;
  const toggle = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          // Players keep the order they are listed in, so ties in rating are stable.
          const ordered = active.map((p) => p.id).filter((id) => picked.includes(id));
          const seeds = seedPlayers(ordered, how, (id) => ratings.get(id) ?? 1000);
          await db().startTournament(view.id, tournamentName, seeds, half);
          await reload();
          onDone();
        });
      }}
    >
      <label className="flex flex-col gap-2">
        <span className="label">Name</span>
        <input className="field" value={tournamentName} onChange={(e) => setName(e.target.value)} maxLength={40} required />
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="label mb-2">Players ({n})</legend>
        <div className="grid grid-cols-2 gap-2">
          {active.map((p) => (
            <label key={p.id} className="flex min-h-11 items-center gap-2 rounded-2xl bg-raised px-3 text-sm font-semibold">
              <input type="checkbox" className="size-5 accent-accent" checked={picked.includes(p.id)} onChange={() => toggle(p.id)} />
              <span className="min-w-0 truncate">{p.name}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2">
        <span className="label">Seeding</span>
        <Segmented
          label="Seeding"
          value={how}
          onChange={setHow}
          options={[
            { value: "rating", label: "By rating" },
            { value: "random", label: "Random draw" },
          ]}
        />
        <p className="text-xs text-muted">{how === "rating" ? "The best players meet as late as possible, using this month's 1v1 ratings." : "Anyone can meet anyone."}</p>
      </div>

      <div className="flex flex-col gap-2">
        <span className="label">Half length (minutes)</span>
        <Segmented label="Half length" value={half} onChange={setHalf} options={[3, 4, 5, 6].map((h) => ({ value: h, label: h }))} />
      </div>

      {n >= MIN_PLAYERS && n <= MAX_PLAYERS && (
        <p className="text-sm text-muted">
          {plural(n - 1, "match", "matches")} in {plural(rounds, "round")}
          {byes > 0 && `. ${plural(byes, "top seed")} ${byes === 1 ? "goes" : "go"} straight to round two`}.
        </p>
      )}
      {error && <ErrorNote message={error} />}
      <button className="btn-primary" disabled={busy || n < MIN_PLAYERS || n > MAX_PLAYERS}>
        Start the knockout
      </button>
      {n > MAX_PLAYERS && <p className="text-center text-xs text-danger">Up to {MAX_PLAYERS} players.</p>}
    </form>
  );
}

/** Rounds side by side; scrolls sideways on a phone. */
export function BracketView({ t, onEnter }: { t: Tournament; onEnter?: (m: BracketMatch) => void }) {
  const { data } = useGroupContext();
  const b = bracket(t, data.matches);
  return (
    <div className="-mx-5 overflow-x-auto px-5 pb-1">
      <ol className="flex min-w-max gap-3">
        {b.rounds.map((row, r) => (
          <li key={r} className="flex w-44 flex-col gap-2">
            <h3 className="label">{roundName(r, b.rounds.length)}</h3>
            <ol className="flex flex-1 flex-col justify-around gap-2">
              {row.map((m) => (
                <li key={m.pos}>
                  <Slot t={t} m={m} next={b.next === m} onEnter={onEnter} />
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Slot({ t, m, next, onEnter }: { t: Tournament; m: BracketMatch; next: boolean; onEnter?: (m: BracketMatch) => void }) {
  const { name } = useGroupContext();
  const playable = !!onEnter && !m.bye && !m.match && !!m.a && !!m.b && !t.cancelledAt;
  const seed = (id: string) => t.seeds.indexOf(id) + 1;
  const line = (id: string | null, goals: number | undefined, pens: boolean) => (
    <div className={`flex items-center gap-2 ${m.winner && id !== m.winner ? "text-muted" : ""} ${id && id === m.winner ? "font-bold" : ""}`}>
      {id ? <span className="w-4 shrink-0 text-[10px] text-muted tabular-nums">{seed(id)}</span> : <span className="w-4 shrink-0" />}
      <span className="min-w-0 flex-1 truncate">{id ? name(id) : m.bye ? "bye" : "…"}</span>
      {goals !== undefined && (
        <span className="tabular-nums">
          {goals}
          {pens && <sup>p</sup>}
        </span>
      )}
    </div>
  );
  const body = (
    <>
      {line(m.a, m.match?.goalsA, m.match?.penaltyWinner === "a")}
      {line(m.b, m.match?.goalsB, m.match?.penaltyWinner === "b")}
    </>
  );
  const cls = `flex w-full flex-col gap-1 rounded-2xl border px-3 py-2 text-left text-sm ${next ? "border-accent/60 bg-accent/5" : "border-foreground/10 bg-surface"}`;
  return playable ? (
    <button className={`${cls} hover:border-accent/60`} onClick={() => onEnter!(m)} aria-label={`Enter result: ${name(m.a!)} v ${name(m.b!)}`}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function ResultSheet({ t, slot, onClose }: { t: Tournament; slot: BracketMatch | null; onClose: () => void }) {
  const { name } = useGroupContext();
  const rounds = roundsFor(t.seeds.length);
  return (
    <Sheet open={!!slot} onClose={onClose} title={slot ? `${roundName(slot.round, rounds)}: ${name(slot.a!)} v ${name(slot.b!)}` : "Result"}>
      {slot && <ResultForm key={`${slot.round}:${slot.pos}`} t={t} slot={slot} onDone={onClose} />}
    </Sheet>
  );
}

function ResultForm({ t, slot, onDone }: { t: Tournament; slot: BracketMatch; onDone: () => void }) {
  const { name, reload } = useGroupContext();
  const [goalsA, setGoalsA] = useState(0);
  const [goalsB, setGoalsB] = useState(0);
  const [penalty, setPenalty] = useState<Side | null>(null);
  const { busy, error, run } = useAction();
  const level = goalsA === goalsB;
  const a = slot.a!;
  const b = slot.b!;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await db().recordTournamentMatch(t.id, slot.round, slot.pos, a, b, goalsA, goalsB, level ? penalty : null);
          await reload();
          onDone();
        });
      }}
    >
      {([
        [a, goalsA, setGoalsA],
        [b, goalsB, setGoalsB],
      ] as const).map(([id, goals, set]) => (
        <div key={id} className="flex items-center justify-between gap-2 rounded-[20px] bg-raised p-3">
          <span className="min-w-0 truncate text-lg font-bold">{name(id)}</span>
          <Stepper value={goals} onChange={set} label={`Goals for ${name(id)}`} />
        </div>
      ))}
      {level && (
        <div className="flex flex-col gap-2">
          <span className="label">Level: who won on penalties?</span>
          <Segmented<Side | "none">
            label="Penalty winner"
            value={penalty ?? "none"}
            onChange={(v) => setPenalty(v === "none" ? null : v)}
            options={[
              { value: "a", label: name(a) },
              { value: "b", label: name(b) },
            ]}
          />
        </div>
      )}
      {error && <ErrorNote message={error} />}
      <button className="btn-primary" disabled={busy || (level && !penalty)}>
        <Icon name="check" />
        Save
      </button>
      <p className="text-center text-xs text-muted">The winner goes through. It counts for the table like any match.</p>
    </form>
  );
}
