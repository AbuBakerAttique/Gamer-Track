"use client";

import Link from "next/link";
import { useState } from "react";
import { ShareCardButton } from "@/components/share-card";
import { Confirm, Empty, ErrorNote, Icon, Segmented, useAction } from "@/components/ui";
import { monthName, ordinal, plural, shortDate } from "@/lib/format";
import { seasonsPlayed } from "@/lib/game/cards";
import { seasonOf } from "@/lib/game/rankings";
import { bestSplit, withTeamsInOrder } from "@/lib/game/queue";
import type { Match, Mode, Size } from "@/lib/game/types";
import { db } from "@/lib/supabase";
import { StreakChip, useGroupContext } from "./context";
import { MatchSheet, PickPlayersSheet, type MatchDraft } from "./match-form";
import { ReadyToPlay } from "./ready-panel";
import { useFlip } from "./use-flip";

const MODES: { value: Mode; label: string; hint: string }[] = [
  { value: "winner", label: "Winner stays on", hint: "Loser to the back" },
  { value: "fair", label: "Fair rotation", hint: "Least played first" },
  { value: "round_robin", label: "Round robin", hint: "Everyone plays everyone (1v1)" },
];

export function TonightTab() {
  const { view } = useGroupContext();
  // Phones: one column. Computers: the sections flow into two columns.
  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start">
      <SeasonCardReady />
      {view.session ? <LiveSession /> : <NoSession />}
      {!view.session && <ReadyToPlay />}
    </div>
  );
}

/** At the start of a month: "your season card is ready" for last month, if you played. */
function SeasonCardReady() {
  const { view, data } = useGroupContext();
  const now = new Date();
  const last = seasonOf(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15)).toISOString());
  if (seasonsPlayed(data, view.me, now.toISOString())[0] !== last) return null;
  const champion = Object.values(view.seasons.find((s) => s.season === last)?.champions ?? {}).includes(view.me);
  return (
    <section className="card flex flex-col gap-3 p-5">
      <span className={champion ? "tag tag-gold self-start" : "tag self-start"}>{champion ? "Champion" : "Season over"}</span>
      <h2 className="display text-3xl">Your {monthName(last)} card is ready</h2>
      <p className="text-sm text-muted">Rating, record, best win and biggest rival. Ratings are back to 1000 for the new month.</p>
      <ShareCardButton
        title={`${monthName(last)} season card`}
        label="See my season card"
        className="btn-primary"
        request={() => ({ kind: "season", groupId: view.id, season: last, playerId: view.me })}
      />
    </section>
  );
}

function LiveSession() {
  const { view, name, admin, data, reload } = useGroupContext();
  const session = view.session!;
  const [draft, setDraft] = useState<MatchDraft | null>(null);
  const [ending, setEnding] = useState(false);
  const { busy, error, run } = useAction();
  const me = view.me;
  const sessionMatches = data.matches.filter((m) => m.sessionId === session.id);
  // Players an admin chose by hand replace the suggestion on this screen until the next
  // result is saved (or someone they chose leaves). Choosing saves nothing.
  const [choosing, setChoosing] = useState(false);
  const [chosen, setChosen] = useState<{ sideA: string[]; sideB: string[]; matches: number; size: Size } | null>(null);
  const chosenNow =
    chosen && chosen.matches === sessionMatches.length && chosen.size === session.size && [...chosen.sideA, ...chosen.sideB].every((id) => session.present.includes(id))
      ? chosen
      : null;
  const suggested = view.suggestion;
  const s = chosenNow
    ? { sideA: chosenNow.sideA, sideB: chosenNow.sideB, reason: "Chosen by an admin.", teamRatings: undefined }
    : suggested;
  const inSuggestion = !!s && [...s.sideA, ...s.sideB].includes(me);
  const ratings2v2 = new Map([...view.tables.season["2v2"].ranked, ...view.tables.season["2v2"].unranked].map((r) => [r.playerId, r.rating]));
  const rating2v2 = (id: string) => ratings2v2.get(id) ?? 1000;
  const myPlace = view.waiting.findIndex((w) => w.playerId === me);
  const flip = useFlip(view.waiting.map((w) => w.playerId).join());
  const team = (ids: string[]) => ids.map(name).join(" + ");
  const streak = s && session.mode === "winner" ? view.streaks[s.sideA[0]]?.[session.size === 1 ? "1v1" : "2v2"]?.win ?? 0 : 0;

  return (
    <>
      {s ? (
        <section key={[...s.sideA, ...s.sideB].join()} className="card animate-slide-in flex flex-col gap-3 p-5">
          <div className="flex items-center justify-between">
            <span className="label">Now playing · {session.size === 1 ? "1v1" : "2v2"}{chosenNow && " · chosen"}</span>
            <span className="tag tag-live">Live now</span>
          </div>
          <h2 className="display text-[40px]">
            {team(s.sideA)} <span className="italic text-muted">v</span> <span className="glow text-accent">{team(s.sideB)}</span>
          </h2>
          <p className="text-sm text-muted">
            {view.defaultHalfLength} minute halves
            {s.teamRatings && ` · team ratings ${s.teamRatings[0]} v ${s.teamRatings[1]}, gap ${Math.abs(s.teamRatings[0] - s.teamRatings[1])}`}
            {streak >= 1 && ` · ${name(s.sideA[0])} is on ${plural(streak, "win")} in a row`}
          </p>
          <p className="text-sm">
            <span className="font-semibold text-accent">Why: </span>
            {s.reason}
          </p>
          {(admin || inSuggestion) && (
            <button className="btn-primary" onClick={() => setDraft({ sideA: s.sideA, sideB: s.sideB, size: session.size })}>
              Enter result
              <Icon name="arrow" />
            </button>
          )}
          {admin && (
            <div className="flex gap-2">
              <button
                className="btn flex-1"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    setChosen(null);
                    const skipping = [...s.sideA, ...s.sideB];
                    await db().skip(view.id, skipping);
                    // 2v2 with four left: save the even split as the order of who is here, so
                    // every screen shows the same teams (see suggest).
                    const left = session.present.filter((id) => !skipping.includes(id) && !session.skipped.includes(id));
                    if (session.size === 2 && left.length === 4) {
                      const split = bestSplit(left, rating2v2);
                      const ordered = withTeamsInOrder(session.present, split.sideA, split.sideB);
                      if (ordered.join() !== session.present.join()) await db().setSession(view.id, session.mode, session.size, ordered);
                    }
                    // Round robin with two left who have played each other: skip them too, so the
                    // skip is set aside and the next pair still to play is suggested (as before).
                    const playedEachOther = (x: string, y: string) =>
                      sessionMatches.some((m) => m.sideA.length === 1 && [m.sideA[0], m.sideB[0]].sort().join() === [x, y].sort().join());
                    if (session.mode === "round_robin" && left.length === 2 && playedEachOther(left[0], left[1])) await db().skip(view.id, left);
                    await reload();
                  })
                }
              >
                <Icon name="skip" size={18} />
                Skip
              </button>
              <button className="btn flex-1" onClick={() => setChoosing(true)}>
                <Icon name="swap" size={18} />
                Change players
              </button>
            </div>
          )}
        </section>
      ) : view.roundRobinDone ? (
        <section className="card flex flex-col gap-3 p-5">
          <h2 className="display text-3xl">Round robin done</h2>
          <p className="text-muted">Everyone here has played everyone. Time to end the session?</p>
          {admin && (
            <button className="btn-primary" onClick={() => setEnding(true)}>
              End session
            </button>
          )}
        </section>
      ) : (
        <Empty title="Not enough players yet">
          Tick at least {session.size * 2} players who are here to get a suggestion.
        </Empty>
      )}
      {error && <ErrorNote message={error} />}

      {myPlace >= 0 && !inSuggestion && <p className="text-center font-semibold">You are {ordinal(myPlace + 1)} in the queue</p>}

      {view.waiting.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="label">Waiting</h3>
          <ol ref={flip} className="flex flex-col gap-1">
            {view.waiting.map((w, i) => (
              <li key={w.playerId} data-flip={w.playerId} className="flex min-h-11 items-center gap-3 rounded-2xl bg-surface px-4">
                <span className="w-5 text-muted tabular-nums">{i + 1}</span>
                <span className="flex flex-1 items-center gap-2 font-semibold">
                  {name(w.playerId)}
                  {w.playerId === me && <span className="text-muted">(you)</span>}
                  <StreakChip playerId={w.playerId} size={session.size} />
                </span>
                <span className="text-sm text-muted">played {w.played}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {admin ? <SessionControls /> : <MyPresence />}

      {sessionMatches.length > 0 && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h3 className="label">Tonight so far</h3>
            <ShareCardButton
              title="Result card"
              label="Share last result"
              className="btn-quiet -mr-3 min-h-9 px-3 text-sm"
              iconSize={16}
              request={() => {
                const latest = sessionMatches[sessionMatches.length - 1];
                return latest ? { kind: "result", groupId: view.id, ref: latest.id } : null;
              }}
            />
          </div>
          {admin && <p className="text-xs text-muted">Tap a result to fix the score or who played.</p>}
          <ResultList
            ids={sessionMatches.map((m) => m.id).reverse()}
            onEdit={admin ? (m) => setDraft({ sideA: m.sideA, sideB: m.sideB, size: m.sideA.length === 2 ? 2 : 1, edit: m }) : undefined}
          />
        </section>
      )}

      <Link href={`/groups/${view.id}/tv`} className="btn lg:hidden">
        <Icon name="tv" size={18} />
        Show on a TV
      </Link>

      {admin && (
        <button className="btn-danger" onClick={() => setEnding(true)}>
          End session
        </button>
      )}

      <MatchSheet draft={draft} onClose={() => setDraft(null)} />
      <PickPlayersSheet
        open={choosing}
        size={session.size}
        current={s ?? { sideA: [], sideB: [] }}
        only={session.present}
        onPick={async (sides) => {
          // Everyone else who is here sits this one out, so every phone and the TV suggest
          // exactly these players. Saving the result clears it, as with any skip.
          const picked = [...sides.sideA, ...sides.sideB];
          const stillSkipped = picked.filter((id) => session.skipped.includes(id));
          // 2v2: the order of who is here carries the teams to every screen (see suggest).
          // 2v2 and round robin: the order of who is here carries the sides to every screen (see suggest).
          const ordered =
            session.size === 2 || session.mode === "round_robin" ? withTeamsInOrder(session.present, sides.sideA, sides.sideB) : session.present;
          if (stillSkipped.length) {
            // A skip cannot be undone directly: leaving and coming back clears it.
            await db().setSession(view.id, session.mode, session.size, session.present.filter((id) => !stillSkipped.includes(id)));
          }
          if (stillSkipped.length || ordered.join() !== session.present.join()) await db().setSession(view.id, session.mode, session.size, ordered);
          const others = session.present.filter((id) => !picked.includes(id));
          if (others.length) await db().skip(view.id, others);
          setChosen({ ...sides, matches: sessionMatches.length, size: session.size });
          await reload();
        }}
        onClose={() => setChoosing(false)}
      />
      <Confirm
        open={ending}
        title="End tonight's session?"
        body={`${plural(sessionMatches.length, "match", "matches")} played. Results stay in the table and history.`}
        action="End session"
        onClose={() => setEnding(false)}
        onConfirm={async () => (await db().endSession(view.id), await reload())}
      />
    </>
  );
}

/** Admins: who is here, the turn rule and 1v1 or 2v2, changed live. */
function SessionControls() {
  const { view, reload } = useGroupContext();
  const session = view.session!;
  const { busy, error, run } = useAction();
  const update = (mode: Mode, size: Size, present: string[]) => run(async () => (await db().setSession(view.id, mode, size, present), await reload()));
  const toggle = (id: string) =>
    update(session.mode, session.size, session.present.includes(id) ? session.present.filter((p) => p !== id) : [...session.present, id]);

  return (
    <details className="card group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-semibold">
        <span>
          Who is here · {session.present.length} · {MODES.find((m) => m.value === session.mode)!.label}
        </span>
        <Icon name="settings" size={18} className="text-muted" />
      </summary>
      <div className="mt-3 flex flex-col gap-4">
        <PresentList present={session.present} onToggle={toggle} disabled={busy} />
        <ModePicker mode={session.mode} size={session.size} onChange={(m, s) => update(m, s, session.present)} disabled={busy} />
        {error && <ErrorNote message={error} />}
      </div>
    </details>
  );
}

function MyPresence() {
  const { view, reload } = useGroupContext();
  const here = view.session!.present.includes(view.me);
  const { busy, error, run } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <button className={here ? "btn" : "btn-primary"} disabled={busy} onClick={() => run(async () => (await db().setPresence(view.id, !here), await reload()))}>
        {here ? "I'm not here any more" : "I'm here"}
      </button>
      {error && <ErrorNote message={error} />}
    </div>
  );
}

function PresentList({ present, onToggle, disabled }: { present: string[]; onToggle: (id: string) => void; disabled?: boolean }) {
  const { view } = useGroupContext();
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="label mb-2">Who is here?</legend>
      {view.players.map((p) => (
        <label key={p.id} className="flex min-h-11 items-center gap-3 rounded-2xl bg-raised px-4">
          <input type="checkbox" className="size-5 accent-accent" checked={present.includes(p.id)} onChange={() => onToggle(p.id)} disabled={disabled} />
          <span className="flex-1 font-semibold">{p.name}</span>
          {p.guest && <span className="text-xs text-muted">guest</span>}
        </label>
      ))}
    </fieldset>
  );
}

function ModePicker({ mode, size, onChange, disabled }: { mode: Mode; size: Size; onChange: (m: Mode, s: Size) => void; disabled?: boolean }) {
  return (
    <>
      <fieldset className="flex flex-col gap-1" disabled={disabled}>
        <legend className="label mb-2">How do turns work?</legend>
        {MODES.map((m) => (
          <label key={m.value} className="flex min-h-11 items-center gap-3 rounded-2xl bg-raised px-4 py-2">
            <input type="radio" name="mode" className="size-5 accent-accent" checked={mode === m.value} onChange={() => onChange(m.value, m.value === "round_robin" ? 1 : size)} />
            <span className="flex flex-col">
              <span className="font-semibold">{m.label}</span>
              <span className="text-xs text-muted">{m.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-2">
        <span className="label">Match type</span>
        <Segmented<Size>
          label="Match type"
          value={size}
          onChange={(s) => onChange(mode, s)}
          options={[
            { value: 1, label: "1v1" },
            { value: 2, label: "2v2", disabled: mode === "round_robin" },
          ]}
        />
      </div>
    </>
  );
}

function NoSession() {
  const { view, admin, data, reload } = useGroupContext();
  const [present, setPresent] = useState<string[]>([]);
  const [mode, setMode] = useState<Mode>("winner");
  const [size, setSize] = useState<Size>(1);
  const { busy, error, run } = useAction();
  const last = view.lastSession;
  const toggle = (id: string) => setPresent((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <>
      {admin ? (
        <section className="card flex flex-col gap-4 p-5">
          <h2 className="display text-3xl">Start tonight</h2>
          <PresentList present={present} onToggle={toggle} />
          <ModePicker mode={mode} size={size} onChange={(m, s) => (setMode(m), setSize(s))} />
          {error && <ErrorNote message={error} />}
          <button className="btn-primary" disabled={busy || present.length < size * 2} onClick={() => run(async () => (await db().setSession(view.id, mode, size, present), await reload()))}>
            Start
            <Icon name="arrow" />
          </button>
          {present.length < size * 2 && <p className="text-center text-xs text-muted">Tick at least {size * 2} players.</p>}
        </section>
      ) : (
        <Empty title="No session running">When an admin starts tonight&apos;s session, who plays next shows here.</Empty>
      )}

      {last && (
        <section className="flex flex-col gap-2">
          <h3 className="label">
            Last session · {shortDate(last.session.startedAt)} · {plural(last.matches.length, "match", "matches")}
          </h3>
          {last.matches.length ? <ResultList ids={[...last.matches].reverse()} /> : <p className="text-sm text-muted">No matches were played.</p>}
          <LastSessionNotes sessionId={last.session.id} matchCount={data.matches.filter((m) => m.sessionId === last.session.id).length} />
          {last.matches.length > 0 && (
            <ShareCardButton
              title="Session recap"
              label="Share the recap"
              className="btn-primary"
              request={() => ({ kind: "recap", groupId: view.id, ref: last.session.id })}
            />
          )}
        </section>
      )}
    </>
  );
}

function LastSessionNotes({ sessionId, matchCount }: { sessionId: string; matchCount: number }) {
  const { data, name } = useGroupContext();
  if (!matchCount) return null;
  const night = data.matches.filter((m) => m.sessionId === sessionId);
  const wins = new Map<string, number>();
  for (const m of night) {
    const winners = m.goalsA > m.goalsB ? m.sideA : m.goalsB > m.goalsA ? m.sideB : [];
    for (const id of winners) wins.set(id, (wins.get(id) ?? 0) + 1);
  }
  const top = [...wins.entries()].sort((a, b) => b[1] - a[1])[0];
  const biggest = [...night].sort((a, b) => Math.abs(b.goalsA - b.goalsB) - Math.abs(a.goalsA - a.goalsB))[0];
  return (
    <div className="card flex flex-col gap-1 text-sm">
      {top && (
        <p>
          <span className="text-muted">Most wins: </span>
          {name(top[0])}, {top[1]}
        </p>
      )}
      {biggest && biggest.goalsA !== biggest.goalsB && (
        <p>
          <span className="text-muted">Biggest win: </span>
          {biggest.sideA.map(name).join(" & ")} {biggest.goalsA}-{biggest.goalsB} {biggest.sideB.map(name).join(" & ")}
        </p>
      )}
    </div>
  );
}

/** Compact list of results by match id. */
export function ResultList({ ids, onEdit }: { ids: string[]; onEdit?: (match: Match) => void }) {
  const { view, name } = useGroupContext();
  const byId = new Map(view.matches.map((m) => [m.id, m]));
  return (
    <ul className="flex flex-col gap-1">
      {ids.map((id) => {
        const m = byId.get(id);
        if (!m) return null;
        const row = (
          <>
            <span className="flex-1 truncate">{m.sideA.map(name).join(" & ")}</span>
            <span className="font-black tabular-nums">
              {m.goalsA}-{m.goalsB}
            </span>
            <span className="flex-1 truncate text-right">{m.sideB.map(name).join(" & ")}</span>
          </>
        );
        return (
          <li key={id}>
            {onEdit ? (
              <button
                type="button"
                className="flex min-h-11 w-full items-center gap-2 rounded-2xl bg-surface px-4 text-left text-sm hover:bg-raised"
                onClick={() => onEdit(m)}
                aria-label={`Edit ${m.sideA.map(name).join(" & ")} ${m.goalsA}-${m.goalsB} ${m.sideB.map(name).join(" & ")}`}
              >
                {row}
                <Icon name="edit" size={16} className="text-muted" />
              </button>
            ) : (
              <div className="flex min-h-11 items-center gap-2 rounded-2xl bg-surface px-4 text-sm">{row}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
