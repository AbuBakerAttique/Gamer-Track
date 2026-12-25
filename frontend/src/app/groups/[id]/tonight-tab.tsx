"use client";

import Link from "next/link";
import { useState } from "react";
import { NameShuffle } from "@/components/name-shuffle";
import { ShareCardButton } from "@/components/share-card";
import {
  Confirm,
  Empty,
  ErrorNote,
  Icon,
  Segmented,
  enter,
  useAction,
  useIntro,
} from "@/components/ui";
import { monthName, ordinal, plural, shortDate } from "@/lib/format";
import { seasonsPlayed } from "@/lib/game/cards";
import { START, seasonOf } from "@/lib/game/rankings";
import { bestSplit, seededShuffle, withTeamsInOrder } from "@/lib/game/queue";
import type { Match, Mode, Size } from "@/lib/game/types";
import { useSharingConfigured } from "@/lib/share";
import { db } from "@/lib/supabase";
import { StreakChip, useGroupContext } from "./context";
import { MatchSheet, PickPlayersSheet, type MatchDraft } from "./match-form";
import { ReadyToPlay } from "./ready-panel";
import { useFlip } from "./use-flip";

/** The "Random" turn rule (migration 20261224200000_random_turns.sql, live since 25 December 2026). */
const RANDOM_MODE_READY = true;

const ALL_MODES: { value: Mode; label: string; hint: string }[] = [
  { value: "winner", label: "Winner stays on", hint: "Loser to the back" },
  { value: "fair", label: "Fair rotation", hint: "Least played first" },
  {
    value: "round_robin",
    label: "Round robin",
    hint: "Everyone plays everyone (1v1)",
  },
  { value: "random", label: "Random", hint: "Any players who are here" },
];
const MODES = ALL_MODES.filter(
  (m) => m.value !== "random" || RANDOM_MODE_READY,
);

export function TonightTab() {
  const { view } = useGroupContext();
  // Phones: one column. Computers: a live session has its own layout (the hero, and a column
  // beside it); otherwise the sections flow into two columns.
  if (view.session) {
    return (
      <div className="flex flex-col gap-5">
        <SeasonCardReady />
        <LiveSession />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start">
      <SeasonCardReady />
      <NoSession />
      <ReadyToPlay />
    </div>
  );
}

/** At the start of a month: "your season card is ready" for last month, if you played. */
function SeasonCardReady() {
  const { view, data } = useGroupContext();
  const sharing = useSharingConfigured();
  const now = new Date();
  const last = seasonOf(
    new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15),
    ).toISOString(),
  );
  if (!sharing || seasonsPlayed(data, view.me, now.toISOString())[0] !== last)
    return null;
  const champion = Object.values(
    view.seasons.find((s) => s.season === last)?.champions ?? {},
  ).includes(view.me);
  return (
    <section className="card flex flex-col gap-3 p-5">
      <span className={champion ? "tag tag-gold self-start" : "tag self-start"}>
        {champion ? "Champion" : "Season over"}
      </span>
      <h2 className="display text-3xl">Your {monthName(last)} card is ready</h2>
      <p className="text-sm text-muted">
        Rating, record, best win and biggest rival. Ratings are back to 0 for
        the new month.
      </p>
      <ShareCardButton
        title={`${monthName(last)} season card`}
        label="See my season card"
        className="btn-primary"
        request={() => ({
          kind: "season",
          groupId: view.id,
          season: last,
          playerId: view.me,
        })}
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
  const [chosen, setChosen] = useState<{
    sideA: string[];
    sideB: string[];
    matches: number;
    size: Size;
    reason?: string;
  } | null>(null);
  const chosenNow =
    chosen &&
    chosen.matches === sessionMatches.length &&
    chosen.size === session.size &&
    [...chosen.sideA, ...chosen.sideB].every((id) =>
      session.present.includes(id),
    )
      ? chosen
      : null;
  const suggested = view.suggestion;
  const s = chosenNow
    ? {
        sideA: chosenNow.sideA,
        sideB: chosenNow.sideB,
        reason: chosenNow.reason ?? "Chosen by an admin.",
        teamRatings: undefined,
      }
    : suggested;
  const inSuggestion = !!s && [...s.sideA, ...s.sideB].includes(me);
  const ratings2v2 = new Map(
    [
      ...view.tables.season["2v2"].ranked,
      ...view.tables.season["2v2"].unranked,
    ].map((r) => [r.playerId, r.rating]),
  );
  const rating2v2 = (id: string) => ratings2v2.get(id) ?? START;
  const myPlace = view.waiting.findIndex((w) => w.playerId === me);
  const flip = useFlip(view.waiting.map((w) => w.playerId).join());
  const team = (ids: string[]) => ids.map(name).join(" + ");
  // Random draws land like a roulette on every screen: when the match changes in a Random session,
  // or here after "Random match". Not when the tab first opens on a match already drawn.
  const [randomPressed, setRandomPressed] = useState(false);
  const pairKey = s ? [...s.sideA, ...s.sideB].join() : "";
  const [prevKey, setPrevKey] = useState(pairKey);
  const [spinFor, setSpinFor] = useState<string | null>(null);
  if (pairKey !== prevKey) {
    setPrevKey(pairKey);
    setSpinFor(
      pairKey && (session.mode === "random" || randomPressed) ? pairKey : null,
    );
    setRandomPressed(false);
  }
  const spin = !!pairKey && spinFor === pairKey;
  const hereNames = session.present.map(name);
  const streak =
    s && session.mode === "winner"
      ? (view.streaks[s.sideA[0]]?.[session.size === 1 ? "1v1" : "2v2"]?.win ??
        0)
      : 0;
  // The entry choreography runs when the tab opens, not when a new pairing replaces the hero.
  const intro = useIntro();
  const e = (motion: string, delay: number, duration?: number) =>
    enter(intro, motion, delay, duration);
  const [
    label,
    chip,
    line1,
    line2,
    meta,
    body,
    primary,
    tools,
    queueLine,
    waitingCard,
    soFarCard,
  ] = [
    e("enter-rise", 0.4, 0.7),
    e("enter-wipe", 0.44, 0.8),
    e("enter-line", 0.56, 1.05),
    e("enter-line", 0.67, 1.05),
    e("enter-rise enter-soft", 0.85, 0.9),
    e("enter-rise enter-soft", 0.9, 0.9),
    e("enter-rise", 1.0, 0.7),
    e("enter-rise", 1.08, 0.7),
    e("enter-slide-r", 0.8, 0.95),
    e("enter-slide-r", 0.8, 0.95),
    e("enter-slide-r", 0.91, 0.95),
  ];

  // Plays exactly these players next. Everyone else who is here sits this one out, so every phone
  // and the TV suggest the same match. Used by "Change players" and "Random match".
  const playThese = async (
    sides: { sideA: string[]; sideB: string[] },
    reason?: string,
  ) => {
    // Everyone else who is here sits this one out, so every phone and the TV suggest
    // exactly these players. Saving the result clears it, as with any skip.
    const picked = [...sides.sideA, ...sides.sideB];
    const stillSkipped = picked.filter((id) => session.skipped.includes(id));
    // 2v2: the order of who is here carries the teams to every screen (see suggest).
    // 2v2 and round robin: the order of who is here carries the sides to every screen (see suggest).
    const ordered =
      session.size === 2 || session.mode === "round_robin"
        ? withTeamsInOrder(session.present, sides.sideA, sides.sideB)
        : session.present;
    if (stillSkipped.length) {
      // A skip cannot be undone directly: leaving and coming back clears it.
      await db().setSession(
        view.id,
        session.mode,
        session.size,
        session.present.filter((id) => !stillSkipped.includes(id)),
      );
    }
    if (stillSkipped.length || ordered.join() !== session.present.join())
      await db().setSession(view.id, session.mode, session.size, ordered);
    const others = session.present.filter((id) => !picked.includes(id));
    if (others.length) await db().skip(view.id, others);
    setChosen({
      ...sides,
      matches: sessionMatches.length,
      size: session.size,
      reason,
    });
    await reload();
  };

  // Random match: draws the next match from everyone who is here, not the same match as now when
  // others could play. Saved like "Change players", so it needs no database change.
  const randomMatch = () =>
    run(async () => {
      const size = session.size;
      const pool = session.present;
      if (pool.length < size * 2) return;
      const now = s ? [...s.sideA, ...s.sideB].sort().join() : "";
      let draw = seededShuffle(pool, Math.floor(Math.random() * 2 ** 32));
      for (
        let i = 0;
        i < 20 &&
        pool.length > size * 2 &&
        draw
          .slice(0, size * 2)
          .sort()
          .join() === now;
        i++
      ) {
        draw = seededShuffle(pool, Math.floor(Math.random() * 2 ** 32));
      }
      setRandomPressed(true);
      await playThese(
        { sideA: draw.slice(0, size), sideB: draw.slice(size, size * 2) },
        `Drawn at random from the ${pool.length} who are here.`,
      );
      setRandomPressed(false);
    });

  return (
    // Computers: the hero with the session's controls, and a 320px column beside it for the queue
    // and tonight's results. Phones: one column, in the order the parts appear below (order-*).
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-6">
      <div className="flex flex-col gap-5 max-lg:contents">
        {s ? (
          <section
            key={[...s.sideA, ...s.sideB].join()}
            className="card card-hero on-white animate-slide-in flex flex-col gap-3 p-5 max-lg:order-1 lg:p-7"
          >
            <Orbit />
            <div className="flex items-center justify-between gap-2">
              <span className={`label ${label.className}`} style={label.style}>
                Now playing · {session.size === 1 ? "1v1" : "2v2"}
                {chosenNow && " · chosen"}
              </span>
              <span
                className={`tag tag-live ${chip.className}`}
                style={chip.style}
              >
                Live now
              </span>
            </div>
            <h2 className="display text-[clamp(2rem,9vw,2.75rem)] lg:text-[3.25rem]">
              <span className="ln">
                <span className={line1.className} style={line1.style}>
                  <span className="glow">
                    <NameShuffle
                      text={team(s.sideA)}
                      names={hereNames}
                      count={session.size}
                      spin={spin}
                      duration={1800}
                    />
                  </span>{" "}
                  <span className="font-normal text-muted italic">v</span>
                </span>
              </span>{" "}
              <span className="ln">
                <span className={line2.className} style={line2.style}>
                  <span className="glow">
                    <NameShuffle
                      text={team(s.sideB)}
                      names={hereNames}
                      count={session.size}
                      spin={spin}
                      duration={2600}
                    />
                  </span>
                </span>
              </span>
            </h2>
            <p
              className={`text-sm text-muted ${meta.className}`}
              style={meta.style}
            >
              {[
                // No match length while Chain Five is on: it has no clock.
                data.chain?.game.status !== "playing" &&
                  `${view.defaultHalfLength} minute halves`,
                s.teamRatings &&
                  `team ratings ${s.teamRatings[0]} v ${s.teamRatings[1]}, gap ${Math.abs(s.teamRatings[0] - s.teamRatings[1])}`,
                streak >= 1 &&
                  `${name(s.sideA[0])} is on ${plural(streak, "win")} in a row`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <p
              className={`text-[15px] leading-6 font-medium text-foreground/92 ${body.className}`}
              style={body.style}
            >
              <span className="font-semibold text-accent">Why: </span>
              {s.reason}
            </p>
            {(admin || inSuggestion) && (
              <button
                className={`btn-primary ${primary.className}`}
                style={primary.style}
                onClick={() =>
                  setDraft({
                    sideA: s.sideA,
                    sideB: s.sideB,
                    size: session.size,
                  })
                }
              >
                Enter result
                <Icon name="arrow" />
              </button>
            )}
            {admin && (
              <div
                className={`flex flex-wrap gap-2 ${tools.className}`}
                style={tools.style}
              >
                <button
                  className="btn flex-1 whitespace-nowrap"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      setChosen(null);
                      const skipping = [...s.sideA, ...s.sideB];
                      await db().skip(view.id, skipping);
                      // 2v2 with four left: save the even split as the order of who is here, so
                      // every screen shows the same teams (see suggest).
                      const left = session.present.filter(
                        (id) =>
                          !skipping.includes(id) &&
                          !session.skipped.includes(id),
                      );
                      if (session.size === 2 && left.length === 4) {
                        const split = bestSplit(left, rating2v2);
                        const ordered = withTeamsInOrder(
                          session.present,
                          split.sideA,
                          split.sideB,
                        );
                        if (ordered.join() !== session.present.join())
                          await db().setSession(
                            view.id,
                            session.mode,
                            session.size,
                            ordered,
                          );
                      }
                      // Round robin with two left who have played each other: skip them too, so the
                      // skip is set aside and the next pair still to play is suggested (as before).
                      const playedEachOther = (x: string, y: string) =>
                        sessionMatches.some(
                          (m) =>
                            m.sideA.length === 1 &&
                            [m.sideA[0], m.sideB[0]].sort().join() ===
                              [x, y].sort().join(),
                        );
                      if (
                        session.mode === "round_robin" &&
                        left.length === 2 &&
                        playedEachOther(left[0], left[1])
                      )
                        await db().skip(view.id, left);
                      await reload();
                    })
                  }
                >
                  <Icon name="skip" size={18} />
                  Skip
                </button>
                <button
                  className="btn flex-1 whitespace-nowrap"
                  onClick={() => setChoosing(true)}
                >
                  <Icon name="swap" size={18} />
                  Change players
                </button>
                <button
                  className="btn flex-1 whitespace-nowrap"
                  disabled={busy}
                  onClick={randomMatch}
                >
                  <Icon name="shuffle" size={18} />
                  Random match
                </button>
              </div>
            )}
            {sessionMatches.length > 0 && (
              <Constellation matches={sessionMatches} intro={intro} />
            )}
          </section>
        ) : view.roundRobinDone ? (
          <section className="card flex flex-col gap-3 p-5 max-lg:order-1">
            <h2 className="display text-3xl">Round robin done</h2>
            <p className="text-muted">
              Everyone here has played everyone. Time to end the session?
            </p>
            {admin && (
              <button className="btn-primary" onClick={() => setEnding(true)}>
                End session
              </button>
            )}
          </section>
        ) : (
          <div className="max-lg:order-1">
            <Empty title="Not enough players yet">
              Tick at least {session.size * 2} players who are here to get a
              suggestion.
            </Empty>
          </div>
        )}
        {error && (
          <div className="max-lg:order-1">
            <ErrorNote message={error} />
          </div>
        )}

        <div className="max-lg:order-4">
          {admin ? <SessionControls /> : <MyPresence />}
        </div>

        <Link
          href={`/groups/${view.id}/tv`}
          className="btn max-lg:order-6 lg:hidden"
        >
          <Icon name="tv" size={18} />
          Show on a TV
        </Link>

        {admin && (
          <button
            className="btn-danger max-lg:order-7"
            onClick={() => setEnding(true)}
          >
            End session
          </button>
        )}
      </div>

      <div className="flex flex-col gap-5 max-lg:contents">
        {myPlace >= 0 && !inSuggestion && (
          <p
            className={`text-center font-semibold max-lg:order-2 ${queueLine.className}`}
            style={queueLine.style}
          >
            You are {ordinal(myPlace + 1)} in the queue
          </p>
        )}

        {view.waiting.length > 0 && (
          <section
            className={`card flex flex-col gap-2 max-lg:order-3 ${waitingCard.className}`}
            style={waitingCard.style}
          >
            <h3 className="label">Waiting</h3>
            <ol ref={flip} className="flex flex-col gap-1">
              {view.waiting.map((w, i) => (
                <li
                  key={w.playerId}
                  data-flip={w.playerId}
                  className="flex min-h-11 items-center gap-3 rounded-2xl bg-white/6 px-4"
                >
                  <span className="w-5 text-muted tabular-nums">{i + 1}</span>
                  <span className="flex flex-1 items-center gap-2 font-semibold">
                    {name(w.playerId)}
                    {w.playerId === me && (
                      <span className="text-muted">(you)</span>
                    )}
                    <StreakChip playerId={w.playerId} size={session.size} />
                  </span>
                  <span className="text-sm whitespace-nowrap text-muted">
                    played {w.played}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {sessionMatches.length > 0 && (
          <section
            className={`card flex flex-col gap-2 max-lg:order-5 ${soFarCard.className}`}
            style={soFarCard.style}
          >
            <div className="flex items-center justify-between">
              <h3 className="label">Tonight so far</h3>
              <ShareCardButton
                title="Result card"
                label="Share last result"
                className="btn-quiet -mr-3 min-h-9 px-3 text-sm"
                iconSize={16}
                request={() => {
                  const latest = sessionMatches[sessionMatches.length - 1];
                  return latest
                    ? { kind: "result", groupId: view.id, ref: latest.id }
                    : null;
                }}
              />
            </div>
            {admin && (
              <p className="text-xs text-muted">
                Tap a result to fix the score or who played.
              </p>
            )}
            <ResultList
              ids={sessionMatches.map((m) => m.id).reverse()}
              onEdit={
                admin
                  ? (m) =>
                      setDraft({
                        sideA: m.sideA,
                        sideB: m.sideB,
                        size: m.sideA.length === 2 ? 2 : 1,
                        edit: m,
                      })
                  : undefined
              }
            />
          </section>
        )}
      </div>

      <MatchSheet draft={draft} onClose={() => setDraft(null)} />
      <PickPlayersSheet
        open={choosing}
        size={session.size}
        current={s ?? { sideA: [], sideB: [] }}
        only={session.present}
        onPick={(sides) => playThese(sides)}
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
    </div>
  );
}

/** Two faint rings behind the hero, with a small light going round them (still on phones). */
function Orbit() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute -top-16 -right-16 -z-10 h-[260px] w-[260px]"
    >
      <svg
        width="260"
        height="260"
        viewBox="0 0 260 260"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.16"
        strokeWidth="1.5"
      >
        <circle cx="130" cy="130" r="90" />
        <circle cx="130" cy="130" r="58" />
      </svg>
      <span className="orbit-dot" />
    </div>
  );
}

const initialsOf = (name: string) => {
  const words = name.split(/\s+/).filter(Boolean);
  return (
    words.length > 1
      ? words
          .slice(0, 2)
          .map((w) => [...w][0])
          .join("")
      : [...(words[0] ?? "?")].slice(0, 2).join("")
  ).toUpperCase();
};

/**
 * Tonight's matches as a constellation along the bottom of the hero: a small cell per match
 * (the score and the winner's initials), joined by a line through a star over each. Bigger wins sit
 * higher. Decorative: "Tonight so far" lists the same results.
 */
function Constellation({
  matches,
  intro,
}: {
  matches: Match[];
  intro: boolean;
}) {
  const { name } = useGroupContext();
  const CELL = 64;
  const STEP = CELL + 10;
  const width = matches.length * STEP - 10;
  const points = matches.map(
    (m, i) =>
      [
        i * STEP + CELL / 2,
        22 - Math.min(Math.abs(m.goalsA - m.goalsB), 4) * 4,
      ] as const,
  );
  const lineAt = 1.5;
  const lineFor = 1.6;
  const line = enter(intro, "enter-draw enter-pen", lineAt, lineFor);
  return (
    <div
      aria-hidden
      className="-mx-5 -mb-5 mt-1 overflow-x-auto border-t border-white/10 px-5 pt-3 pb-4 [scrollbar-width:none] lg:-mx-7 lg:-mb-7 lg:px-7"
    >
      <div style={{ width }}>
        <svg width={width} height="28" className="block overflow-visible">
          {points.length > 1 && (
            <polyline
              points={points.map((p) => p.join(",")).join(" ")}
              pathLength={1}
              stroke="var(--color-accent)"
              className={`constellation-line ${line.className}`}
              style={line.style}
            />
          )}
          {points.map(([x, y], i) => {
            const star = enter(
              intro,
              "enter-star",
              lineAt +
                lineFor *
                  0.85 *
                  (points.length > 1 ? i / (points.length - 1) : 0),
              0.6,
            );
            return (
              <circle
                key={matches[i].id}
                cx={x}
                cy={y}
                r="2.5"
                className={`star-dot ${star.className}`}
                style={star.style}
              />
            );
          })}
        </svg>
        <ol className="mt-1 flex gap-2.5">
          {matches.map((m, i) => {
            const winners =
              m.goalsA > m.goalsB
                ? m.sideA
                : m.goalsB > m.goalsA
                  ? m.sideB
                  : [];
            const cell = enter(
              intro,
              "enter-rise",
              1.26 + 0.07 * Math.min(i, 12),
              0.6,
            );
            return (
              <li
                key={m.id}
                style={{ width: CELL, ...cell.style }}
                className={`glass-chip flex flex-col items-center rounded-xl py-1.5 ${cell.className}`}
              >
                <span className="num text-sm font-semibold">
                  {m.goalsA}-{m.goalsB}
                </span>
                <span className="text-[11px] font-semibold tracking-wide text-muted">
                  {winners.length
                    ? winners.map((id) => initialsOf(name(id))).join("+")
                    : "–"}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

/** Admins: who is here, the turn rule and 1v1 or 2v2, changed live. */
function SessionControls() {
  const { view, reload } = useGroupContext();
  const session = view.session!;
  const { busy, error, run } = useAction();
  const update = (mode: Mode, size: Size, present: string[]) =>
    run(
      async () => (
        await db().setSession(view.id, mode, size, present),
        await reload()
      ),
    );
  const toggle = (id: string) =>
    update(
      session.mode,
      session.size,
      session.present.includes(id)
        ? session.present.filter((p) => p !== id)
        : [...session.present, id],
    );

  return (
    <details className="card group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-semibold">
        <span>
          Who is here · {session.present.length} ·{" "}
          {ALL_MODES.find((m) => m.value === session.mode)!.label}
        </span>
        <Icon name="settings" size={18} className="text-muted" />
      </summary>
      <div className="mt-3 flex flex-col gap-4">
        <PresentList
          present={session.present}
          onToggle={toggle}
          disabled={busy}
        />
        <ModePicker
          mode={session.mode}
          size={session.size}
          onChange={(m, s) => update(m, s, session.present)}
          disabled={busy}
        />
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
      <button
        className={here ? "btn" : "btn-primary"}
        disabled={busy}
        onClick={() =>
          run(
            async () => (
              await db().setPresence(view.id, !here),
              await reload()
            ),
          )
        }
      >
        {here ? "I'm not here any more" : "I'm here"}
      </button>
      {error && <ErrorNote message={error} />}
    </div>
  );
}

/** A ticked choice stands out: a lit edge and a lighter fill. */
const CHOICE =
  "rounded-2xl bg-raised ring-1 ring-transparent transition has-checked:ring-accent has-disabled:opacity-60 hover:bg-white/16";

function PresentList({
  present,
  onToggle,
  onAll,
  disabled,
}: {
  present: string[];
  onToggle: (id: string) => void;
  /** Ticks everyone, or unticks everyone when all are ticked. Hidden when not given. */
  onAll?: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const { view } = useGroupContext();
  const all =
    view.players.length > 0 &&
    view.players.every((p) => present.includes(p.id));
  return (
    <fieldset className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <legend className="label">
          Who is here? ·{" "}
          {present.filter((id) => view.players.some((p) => p.id === id)).length}{" "}
          of {view.players.length}
        </legend>
        {onAll && (
          <button
            type="button"
            className="text-xs font-semibold text-accent underline-offset-2 hover:underline"
            onClick={() => onAll(all ? [] : view.players.map((p) => p.id))}
          >
            {all ? "Clear" : "Select all"}
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {view.players.map((p) => (
          <label
            key={p.id}
            className={`flex min-h-11 cursor-pointer items-center gap-2.5 px-3 sm:gap-3 sm:px-4 ${CHOICE}`}
          >
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-accent"
              checked={present.includes(p.id)}
              onChange={() => onToggle(p.id)}
              disabled={disabled}
            />
            <span className="min-w-0 flex-1 truncate font-semibold">
              {p.name}
            </span>
            {p.guest && <span className="text-xs text-muted">guest</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ModePicker({
  mode,
  size,
  onChange,
  disabled,
  action,
}: {
  mode: Mode;
  size: Size;
  onChange: (m: Mode, s: Size) => void;
  disabled?: boolean;
  /** Shown beside the match type on wider screens, such as the Start button. */
  action?: React.ReactNode;
}) {
  return (
    <>
      <fieldset className="flex flex-col gap-2" disabled={disabled}>
        <legend className="label mb-2">How do turns work?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {MODES.map((m) => (
            <label
              key={m.value}
              className={`flex min-h-11 cursor-pointer items-start gap-3 px-4 py-2.5 sm:px-3 ${CHOICE}`}
            >
              <input
                type="radio"
                name="mode"
                className="mt-0.5 size-4.5 shrink-0 accent-accent"
                checked={mode === m.value}
                onChange={() =>
                  onChange(m.value, m.value === "round_robin" ? 1 : size)
                }
              />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-semibold leading-tight">{m.label}</span>
                <span className="text-xs text-muted">{m.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-2 sm:flex-1">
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
        {action && <div className="flex flex-col sm:flex-1">{action}</div>}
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
  const toggle = (id: string) =>
    setPresent((p) =>
      p.includes(id) ? p.filter((x) => x !== id) : [...p, id],
    );

  return (
    <>
      {admin ? (
        <section className="card flex flex-col gap-4 p-5">
          <h2 className="display text-3xl">Start tonight</h2>
          <PresentList present={present} onToggle={toggle} onAll={setPresent} />
          <ModePicker
            mode={mode}
            size={size}
            onChange={(m, s) => (setMode(m), setSize(s))}
            action={
              <button
                className="btn-primary"
                disabled={busy || present.length < size * 2}
                onClick={() =>
                  run(
                    async () => (
                      await db().setSession(view.id, mode, size, present),
                      await reload()
                    ),
                  )
                }
              >
                Start
                <Icon name="arrow" />
              </button>
            }
          />
          {error && <ErrorNote message={error} />}
          {present.length < size * 2 && (
            <p className="text-center text-xs text-muted">
              Tick at least {size * 2} players.
            </p>
          )}
        </section>
      ) : (
        <Empty title="No session running">
          When an admin starts tonight&apos;s session, who plays next shows
          here.
        </Empty>
      )}

      {last && (
        <section className="flex flex-col gap-2">
          <h3 className="label">
            Last session · {shortDate(last.session.startedAt)} ·{" "}
            {plural(last.matches.length, "match", "matches")}
          </h3>
          {last.matches.length ? (
            <ResultList ids={[...last.matches].reverse()} />
          ) : (
            <p className="text-sm text-muted">No matches were played.</p>
          )}
          <LastSessionNotes
            sessionId={last.session.id}
            matchCount={
              data.matches.filter((m) => m.sessionId === last.session.id).length
            }
          />
          {last.matches.length > 0 && (
            <ShareCardButton
              title="Session recap"
              label="Share the recap"
              className="btn-primary"
              request={() => ({
                kind: "recap",
                groupId: view.id,
                ref: last.session.id,
              })}
            />
          )}
        </section>
      )}
    </>
  );
}

function LastSessionNotes({
  sessionId,
  matchCount,
}: {
  sessionId: string;
  matchCount: number;
}) {
  const { data, name } = useGroupContext();
  if (!matchCount) return null;
  const night = data.matches.filter((m) => m.sessionId === sessionId);
  const wins = new Map<string, number>();
  for (const m of night) {
    const winners =
      m.goalsA > m.goalsB ? m.sideA : m.goalsB > m.goalsA ? m.sideB : [];
    for (const id of winners) wins.set(id, (wins.get(id) ?? 0) + 1);
  }
  const top = [...wins.entries()].sort((a, b) => b[1] - a[1])[0];
  const biggest = [...night].sort(
    (a, b) => Math.abs(b.goalsA - b.goalsB) - Math.abs(a.goalsA - a.goalsB),
  )[0];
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
          {biggest.sideA.map(name).join(" & ")} {biggest.goalsA}-
          {biggest.goalsB} {biggest.sideB.map(name).join(" & ")}
        </p>
      )}
    </div>
  );
}

/** Compact list of results by match id. */
export function ResultList({
  ids,
  onEdit,
}: {
  ids: string[];
  onEdit?: (match: Match) => void;
}) {
  const { view, name } = useGroupContext();
  const byId = new Map(view.matches.map((m) => [m.id, m]));
  return (
    <ul className="flex flex-col gap-1">
      {ids.map((id) => {
        const m = byId.get(id);
        if (!m) return null;
        const row = (
          <>
            <span className="flex-1 truncate">
              {m.sideA.map(name).join(" & ")}
            </span>
            <span className="num font-semibold">
              {m.goalsA}-{m.goalsB}
            </span>
            <span className="flex-1 truncate text-right">
              {m.sideB.map(name).join(" & ")}
            </span>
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
              <div className="flex min-h-11 items-center gap-2 rounded-2xl bg-surface px-4 text-sm">
                {row}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
