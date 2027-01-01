"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { RandomDraw } from "@/components/random-draw";
import { SignedIn } from "@/components/signed-in";
import { useSoundUnlock } from "@/lib/sound";
import { Icon, signed, useAction } from "@/components/ui";
import { monthName, plural } from "@/lib/format";
import {
  TEAM_COLOURS,
  linesToWin,
  teamOfSeat,
  type ChainGame,
} from "@/lib/game/chain";
import {
  chainMoment,
  chainScore,
  freshResult,
  tvBoard,
  tvChain,
} from "@/lib/game/tv";
import type { MatchView } from "@/lib/game/types";
import { useGroupContext } from "../context";
import { GroupLoader } from "../group-screen";
import { MatchSheet, PickPlayersSheet, type MatchDraft } from "../match-form";
import { drawSides, playSides } from "../random-match";

export default function TvScreen() {
  return (
    <SignedIn>
      {(userId) => (
        <GroupLoader userId={userId}>
          <Tv />
        </GroupLoader>
      )}
    </SignedIn>
  );
}

/**
 * Game night on the TV or a laptop: who is playing, who is next, tonight's results and the
 * table, in type big enough to read from the sofa. Updates live, like the rest of the group.
 */
function Tv() {
  const { view, name, data, profiles, admin, reload } = useGroupContext();
  const board = tvBoard(view);
  const team = (ids: string[]) => ids.map(name).join(" + ");
  const flash = useFullTime(view.matches[0]);
  const chain = view.chainFive ? tvChain(data.chain) : null;
  const moment = useChainMoment(data.chain?.game ?? null);
  const userName = (uid: string) =>
    data.players.find((p) => p.userId === uid && !p.removedAt)?.name ??
    profiles.get(uid)?.displayName ??
    "Someone";
  // Chain Five on its own fills the main panel; football shows when a session is on, or when nothing is.
  const showFootball = !!view.session || !chain;
  // Random sessions: a new match drawn after a saved result lands like a roulette (after the
  // full-time screen, so it is seen). Not when an admin changes players or skips: they were picked.
  const now = board.state === "playing" ? board.nowPlaying : null;
  const pairKey = now ? [...now.sideA, ...now.sideB].join() : "";
  const played = view.session ? data.matches.filter((m) => m.sessionId === view.session!.id).length : 0;
  const [prevKey, setPrevKey] = useState(pairKey);
  const [prevPlayed, setPrevPlayed] = useState(played);
  const [spinFor, setSpinFor] = useState<string | null>(null);
  // Admins can draw a random match from here too; it rolls on this screen in any mode.
  const [randomPressed, setRandomPressed] = useState(false);
  const random = useAction();
  if (pairKey !== prevKey || played !== prevPlayed) {
    const afterResult = played !== prevPlayed;
    setPrevKey(pairKey);
    setPrevPlayed(played);
    if (pairKey !== prevKey) {
      setSpinFor(pairKey && ((view.session?.mode === "random" && afterResult) || randomPressed) ? pairKey : null);
      setRandomPressed(false);
    }
  }
  // Enter result: admins, or a player in the match, as on the Tonight tab. Then Random draws the next.
  const [draft, setDraft] = useState<MatchDraft | null>(null);
  const canEnter =
    !!view.session &&
    !!now &&
    (admin || [...now.sideA, ...now.sideB].includes(view.me));
  const canDraw =
    admin &&
    !!view.session &&
    view.session.present.length >= view.session.size * 2;
  const randomMatch = () =>
    random.run(async () => {
      const session = view.session;
      const sides = session && drawSides(session, now);
      if (!session || !sides) return;
      setRandomPressed(true);
      await playSides(view.id, session, sides);
      await reload();
    });
  // Change players: an admin swaps in someone else (one is on a call, or has gone). Saved, so every screen shows it.
  const [choosing, setChoosing] = useState(false);
  const changePlayers = async (sides: { sideA: string[]; sideB: string[] }) => {
    if (!view.session) return;
    await playSides(view.id, view.session, sides);
    await reload();
  };
  const spin = !!pairKey && spinFor === pairKey;
  const hereNames = (view.session?.present ?? []).map(name);
  const size = view.session?.size ?? 1;
  useWakeLock();
  useSoundUnlock();

  return (
    <div className="fixed inset-0 overflow-x-hidden overflow-y-auto text-foreground lg:overflow-hidden">
      <div className="relative flex min-h-full flex-col gap-[2.5vh] p-5 lg:h-full lg:p-[4vh]">
        <header className="flex items-center gap-2 sm:gap-4">
          <h1 className="display min-w-0 truncate text-[clamp(1.5rem,3.5vh,3rem)]">
            {view.name}
          </h1>
          {view.session && (
            <span className="tag tag-live text-[clamp(0.7rem,1.4vh,1rem)]">
              Live
            </span>
          )}
          {board.mode && view.session && (
            <span className="hidden text-[clamp(0.9rem,2vh,1.5rem)] text-foreground/80 sm:inline">
              {board.mode}
            </span>
          )}
          <span className="flex-1" />
          <Clock />
          <Controls groupId={view.id} />
        </header>

        <main className="grid flex-1 gap-[3vh] lg:min-h-0 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-[3vh] lg:min-h-0">
            {chain && <ChainPanel game={chain} userName={userName} />}

            {showFootball && (
              <section className="glass-card on-white flex flex-1 items-center gap-[3vh] rounded-[4vh] p-6 lg:min-h-0 lg:p-[4vh]">
                <div className="min-w-0 flex-1">
                  {board.state === "playing" && board.nowPlaying ? (
                    <div
                      key={[
                        ...board.nowPlaying.sideA,
                        ...board.nowPlaying.sideB,
                      ].join()}
                      className="animate-slide-in flex flex-col gap-[2vh]"
                    >
                      <span className="label text-[clamp(0.8rem,1.8vh,1.25rem)] text-foreground/80">
                        Now playing
                      </span>
                      <p className="display text-[clamp(2.25rem,min(9vh,10vw),8rem)]">
                        {team(board.nowPlaying.sideA)}{" "}
                        <span className="text-foreground/80 italic">v</span>{" "}
                        <span className="glow">
                          {team(board.nowPlaying.sideB)}
                        </span>
                      </p>
                      <p className="text-[clamp(1rem,2.4vh,1.75rem)] text-foreground/80">
                        {[
                          // No match length while Chain Five is on: it has no clock.
                          !chain && `${view.defaultHalfLength} minute halves`,
                          board.winStreak >= 1 &&
                            `${name(board.nowPlaying.sideA[0])} is on ${plural(board.winStreak, "win")} in a row`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {(canDraw || canEnter) && (
                        <TvActions
                          onResult={
                            canEnter
                              ? () =>
                                  now &&
                                  setDraft({
                                    sideA: now.sideA,
                                    sideB: now.sideB,
                                    size,
                                  })
                              : undefined
                          }
                          onRandom={canDraw ? randomMatch : undefined}
                          onChange={canDraw ? () => setChoosing(true) : undefined}
                          busy={random.busy}
                          error={random.error}
                        />
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-[2vh]">
                      <p className="display text-[clamp(2rem,7vh,6rem)]">
                        {board.state === "roundRobinDone"
                          ? "Round robin done"
                          : board.state === "needPlayers"
                            ? "Waiting for players"
                            : "No game on"}
                      </p>
                      <p className="text-[clamp(1rem,2.4vh,1.75rem)] text-foreground/80">
                        {board.state === "roundRobinDone"
                          ? "Everyone has played everyone."
                          : board.state === "needPlayers"
                            ? `Tick at least ${board.size * 2} players who are here, on a phone.`
                            : "Start tonight's session on a phone, and this screen follows along."}
                      </p>
                    </div>
                  )}
                </div>
                <GamePicture src="/games/football.svg" alt="Football" />
              </section>
            )}

            {board.queue.length > 0 && (
              <section className="flex flex-col gap-[1.5vh]">
                <h2 className="label text-[clamp(0.8rem,1.8vh,1.25rem)] text-foreground/80">
                  Next up
                </h2>
                <ol className="flex flex-wrap gap-[1.2vh]">
                  {board.queue.slice(0, 8).map((w, i) => (
                    <li
                      key={w.playerId}
                      className="flex items-center gap-[1vh] glass-chip rounded-full py-[0.8vh] pr-[2.2vh] pl-[0.8vh] text-[clamp(1rem,2.6vh,2rem)] font-bold"
                    >
                      <span className="grid size-[4.5vh] min-h-7 min-w-7 place-items-center rounded-full bg-white/10 text-[0.7em] text-foreground/80">
                        {i + 1}
                      </span>
                      {name(w.playerId)}
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {board.results.length > 0 && (
              <section className="flex flex-col gap-[1.5vh]">
                <h2 className="label text-[clamp(0.8rem,1.8vh,1.25rem)] text-foreground/80">
                  {view.session ? "Tonight" : "Last results"}
                </h2>
                <ul className="grid gap-[1vh] sm:grid-cols-2">
                  {board.results.map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center gap-[1.5vh] glass-chip rounded-[2vh] px-[2vh] py-[1.2vh] text-[clamp(0.9rem,2.2vh,1.6rem)]"
                    >
                      <span className="min-w-0 flex-1 truncate text-right font-semibold">
                        {team(m.sideA)}
                      </span>
                      <b className="shrink-0 tabular-nums">
                        {m.goalsA}–{m.goalsB}
                      </b>
                      <span className="min-w-0 flex-1 truncate font-semibold">
                        {team(m.sideB)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <section className="hidden min-h-0 flex-col gap-[1.5vh] lg:flex">
            <h2 className="label text-[clamp(0.8rem,1.8vh,1.25rem)] text-foreground/80">
              {monthName(view.season)} table ·{" "}
              {board.size === 1 ? "1v1" : "2v2"}
            </h2>
            <ol className="glass-card flex min-h-0 flex-col overflow-hidden rounded-[3vh] p-0">
              {board.table.length === 0 && (
                <li className="p-[3vh] text-[clamp(1rem,2.2vh,1.5rem)] text-foreground/80">
                  No matches this month yet.
                </li>
              )}
              {board.table.map((r) => (
                <li
                  key={r.playerId}
                  className={`flex items-center gap-[2vh] border-white/[0.06] px-[2.5vh] py-[1.4vh] text-[clamp(1rem,2.5vh,1.9rem)] not-first:border-t ${r.rank === 1 ? "text-gold" : ""}`}
                >
                  <span className="w-[3ch] shrink-0 num font-semibold text-foreground/80">
                    {r.rank ?? "–"}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-bold">
                    {name(r.playerId)}
                  </span>
                  {r.tonight !== 0 && (
                    <span
                      className={`text-[0.7em] font-bold tabular-nums ${r.tonight > 0 ? "text-gain" : "text-danger"}`}
                    >
                      {signed(Math.round(r.tonight))}
                    </span>
                  )}
                  <span className="text-[0.7em] text-foreground/80 tabular-nums">
                    {r.won}-{r.drawn}-{r.lost}
                  </span>
                  <span className="w-[4ch] text-right num">
                    {Math.round(r.rating)}
                  </span>
                </li>
              ))}
            </ol>
            <p className="text-[clamp(0.8rem,1.7vh,1.2rem)] text-foreground/80">
              – fewer than 3 matches. Ratings start at 0 each month.
            </p>
          </section>
        </main>
      </div>

      <MatchSheet draft={draft} onClose={() => setDraft(null)} />
      {view.session && (
        <PickPlayersSheet
          open={choosing}
          size={view.session.size}
          current={now ?? { sideA: [], sideB: [] }}
          only={view.session.present}
          onPick={changePlayers}
          onClose={() => setChoosing(false)}
        />
      )}
      {flash && <FullTime match={flash} team={team} />}
      {/* A random draw rolls after the full-time screen, so both are seen. */}
      {!flash && spin && now && (
        <RandomDraw
          sideA={team(now.sideA)}
          sideB={team(now.sideB)}
          names={hereNames}
          count={size}
          onDone={() => setSpinFor(null)}
        />
      )}
      {!flash && moment && data.chain && (
        <ChainMomentScreen
          game={data.chain.game}
          moment={moment}
          userName={userName}
        />
      )}
    </div>
  );
}

/** Under the match on the TV: enter its result, draw a random match next, or change players (admins). */
function TvActions({
  onResult,
  onRandom,
  onChange,
  busy,
  error,
}: {
  onResult?: () => void;
  onRandom?: () => void;
  onChange?: () => void;
  busy: boolean;
  error: string;
}) {
  const big =
    "min-h-[clamp(3rem,7vh,5rem)] gap-[1vh] rounded-full px-[3vh] text-[clamp(1rem,2.6vh,2rem)]";
  // Random match and Change players: smaller, side by side, so they stay inside the card.
  const small =
    "min-h-[clamp(2.5rem,5.5vh,4rem)] gap-[1vh] rounded-full px-[2.2vh] text-[clamp(0.9rem,2vh,1.5rem)]";
  return (
    <div className="flex flex-wrap items-center gap-[2vh] pt-[1vh]">
      {onResult && (
        <button
          type="button"
          className={`btn btn-primary ${big}`}
          onClick={onResult}
        >
          Enter result
          <Icon name="arrow" size={28} />
        </button>
      )}
      {onRandom && (
        <button
          type="button"
          className={`btn ${small}`}
          disabled={busy}
          onClick={onRandom}
        >
          <Icon name="shuffle" size={22} />
          {busy ? "Drawing…" : "Random match"}
        </button>
      )}
      {onChange && (
        <button type="button" className={`btn ${small}`} disabled={busy} onClick={onChange}>
          <Icon name="swap" size={22} />
          Change players
        </button>
      )}
      {error && (
        <span className="text-[clamp(0.9rem,2vh,1.4rem)] text-danger">
          {error}
        </span>
      )}
    </div>
  );
}

/** The game's picture, beside what is being played. Hidden on narrow screens. */
function GamePicture({ src, alt }: { src: string; alt: string }) {
  return (
    <Image
      src={src}
      alt={alt}
      width={160}
      height={120}
      unoptimized
      className="hidden aspect-[4/3] h-auto w-[clamp(7rem,26vh,22rem)] shrink-0 rounded-[2.5vh] shadow-lg sm:block"
    />
  );
}

/** The players on one Chain Five team, by name. */
function teamNames(
  game: ChainGame,
  t: number,
  userName: (uid: string) => string,
) {
  return game.seats
    .filter((_, i) => teamOfSeat(i, game.teams) === t)
    .map(userName)
    .join(" + ");
}

/** Each team's lines, big, with the team's colour and players: the Chain Five scoreboard. */
function ChainScore({
  game,
  userName,
  big,
}: {
  game: ChainGame;
  userName: (uid: string) => string;
  big?: boolean;
}) {
  const score = chainScore(game);
  return (
    <ol
      className="flex flex-wrap items-stretch gap-[2vh]"
      aria-label="Lines each team has made"
    >
      {score.map((lines, t) => (
        <li
          key={t}
          className={`flex min-w-0 flex-1 basis-[12rem] items-center gap-[2vh] glass-chip rounded-[3vh] px-[2.5vh] py-[1.5vh] ${game.winner !== null && game.winner !== t ? "opacity-60" : ""}`}
        >
          <span
            aria-hidden
            className="size-[clamp(1.25rem,4vh,3rem)] shrink-0 rounded-full"
            style={{ background: TEAM_COLOURS[t].chip }}
          />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[clamp(1rem,2.6vh,2rem)] font-bold">
              {TEAM_COLOURS[t].name}
            </span>
            <span className="truncate text-[clamp(0.8rem,1.9vh,1.4rem)] text-foreground/80">
              {teamNames(game, t, userName)}
            </span>
          </span>
          <span
            className={`display tabular-nums ${big ? "text-[clamp(3rem,13vh,10rem)]" : "text-[clamp(2.5rem,9vh,7rem)]"}`}
          >
            {lines}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Chain Five being played: the score in lines, the lines needed to win, and whose turn it is. No clock. */
function ChainPanel({
  game,
  userName,
}: {
  game: ChainGame;
  userName: (uid: string) => string;
}) {
  const need = linesToWin(game.teams);
  const turnTeam = teamOfSeat(game.turn, game.teams);
  return (
    <section className="glass-card on-white flex flex-1 flex-col justify-center gap-[2.5vh] rounded-[4vh] p-6 lg:min-h-0 lg:p-[4vh]">
      <div className="flex items-center gap-[3vh]">
        <div className="flex min-w-0 flex-1 flex-col gap-[1.5vh]">
          <span className="label text-[clamp(0.8rem,1.8vh,1.25rem)] text-foreground/80">
            Now playing · Chain Five
          </span>
          <p className="display text-[clamp(2rem,7vh,6rem)]">
            First to {need} {need === 1 ? "line" : "lines"}
          </p>
          <p className="flex items-center gap-[1vh] text-[clamp(1rem,2.4vh,1.75rem)] text-foreground/80">
            <span
              aria-hidden
              className="inline-block size-[1.8vh] min-h-3 min-w-3 rounded-full"
              style={{ background: TEAM_COLOURS[turnTeam].chip }}
            />
            {userName(game.seats[game.turn])}&apos;s turn
          </p>
        </div>
        <GamePicture src="/games/chain.svg" alt="Chain Five board" />
      </div>
      <ChainScore game={game} userName={userName} />
    </section>
  );
}

/** A Chain Five line or win fills the screen for a few seconds. */
function ChainMomentScreen({
  game,
  moment,
  userName,
}: {
  game: ChainGame;
  moment: { kind: "line" | "win"; team: number };
  userName: (uid: string) => string;
}) {
  const colour = TEAM_COLOURS[moment.team];
  return (
    <div
      className="animate-fade-in fixed inset-0 z-10 grid place-items-center bg-background p-[6vh]"
      role="status"
      aria-live="polite"
    >
      <div className="animate-slide-in flex w-full max-w-[min(90vw,140vh)] flex-col items-center gap-[3vh] text-center">
        <span className="label text-[clamp(1rem,2.5vh,2rem)] text-accent">
          {moment.kind === "win" ? "Game over" : "Line of five!"}
        </span>
        <p className="display flex items-center gap-[2vh] text-[clamp(2.5rem,9vh,8rem)]">
          <span
            aria-hidden
            className="inline-block size-[0.7em] rounded-full"
            style={{ background: colour.chip }}
          />
          {moment.kind === "win"
            ? `${colour.name} win`
            : `${colour.name} score`}
        </p>
        <p className="text-[clamp(1rem,2.8vh,2.2rem)] text-foreground/80">
          {teamNames(game, moment.team, userName)}
        </p>
        <div className="w-full">
          <ChainScore game={game} userName={userName} big />
        </div>
        {moment.kind === "line" && (
          <p className="text-[clamp(1rem,2.4vh,1.75rem)] text-foreground/80">
            First to {linesToWin(game.teams)} wins
          </p>
        )}
      </div>
    </div>
  );
}

const CHAIN_MOMENT_MS = { line: 6000, win: 15000 };

/** A Chain Five line or win, for a few seconds after it happens. */
function useChainMoment(latest: ChainGame | null) {
  const [previous, setPrevious] = useState(latest);
  const [shown, setShown] = useState<ReturnType<typeof chainMoment>>(null);
  if (latest !== previous) {
    setPrevious(latest);
    const m = chainMoment(previous, latest);
    if (m) setShown(m);
  }
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), CHAIN_MOMENT_MS[shown.kind]);
    return () => clearTimeout(t);
  }, [shown]);
  return shown;
}

/** A new result fills the screen for a few seconds. */
function FullTime({
  match,
  team,
}: {
  match: MatchView;
  team: (ids: string[]) => string;
}) {
  const winA = match.goalsA > match.goalsB || match.penaltyWinner === "a";
  const winB = match.goalsB > match.goalsA || match.penaltyWinner === "b";
  const change = Math.round(match.change);
  const changeB = Math.round(match.changeB);
  // Each side's rating change, the bigger gain first.
  const sides: [string[], number][] = change >= changeB ? [[match.sideA, change], [match.sideB, changeB]] : [[match.sideB, changeB], [match.sideA, change]];
  return (
    <div
      className="animate-fade-in fixed inset-0 z-10 grid place-items-center bg-background p-[6vh]"
      role="status"
      aria-live="polite"
    >
      <div className="animate-slide-in flex flex-col items-center gap-[3vh] text-center">
        <span className="label text-[clamp(1rem,2.5vh,2rem)] text-accent">
          Full time
        </span>
        <p className="display flex flex-wrap items-center justify-center gap-x-[3vh] text-[clamp(2.5rem,9vh,8rem)]">
          <span className={winA ? "" : "text-foreground/80"}>
            {team(match.sideA)}
          </span>
          <span className="glow tabular-nums">
            {match.goalsA}–{match.goalsB}
          </span>
          <span className={winB ? "" : "text-foreground/80"}>
            {team(match.sideB)}
          </span>
        </p>
        {match.penaltyWinner && (
          <p className="text-[clamp(1rem,2.5vh,2rem)] text-foreground/80">
            {team(match.penaltyWinner === "a" ? match.sideA : match.sideB)} won
            on penalties{match.penaltiesA != null && match.penaltiesB != null && ` ${match.penaltiesA}–${match.penaltiesB}`}
          </p>
        )}
        {(change !== 0 || changeB !== 0) && (
          <p className="text-[clamp(1rem,2.8vh,2.2rem)] font-bold">
            {sides.map(([ids, c], i) => (
              <span key={i}>
                {i > 0 && <span className="text-foreground/80"> · </span>}
                <span className={c >= 0 ? "text-gain" : "text-danger"}>
                  {team(ids)} {signed(c)}
                </span>
              </span>
            ))}
          </p>
        )}
      </div>
    </div>
  );
}

const FULL_TIME_MS = 8000;

/** The newest result, for a few seconds after it arrives. */
function useFullTime(latest: MatchView | undefined): MatchView | null {
  const [previous, setPrevious] = useState(latest);
  const [shown, setShown] = useState<MatchView | null>(null);
  if (latest?.id !== previous?.id) {
    setPrevious(latest);
    const fresh = freshResult(previous, latest);
    if (fresh) setShown(fresh);
  }
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), FULL_TIME_MS);
    return () => clearTimeout(t);
  }, [shown]);
  return shown;
}

/** Keeps the screen on while TV mode is open, where the browser allows it. */
function useWakeLock() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const take = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then(
        (l) => {
          if (gone) l.release().catch(() => {});
          else lock = l;
        },
        () => {},
      );
    };
    take();
    // The browser drops the lock when the tab is hidden; take it again on return.
    document.addEventListener("visibilitychange", take);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", take);
      lock?.release().catch(() => {});
    };
  }, []);
}

function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  if (!now) return null;
  return (
    <span className="hidden text-[clamp(1rem,3vh,2.5rem)] num whitespace-nowrap text-foreground/80 sm:inline">
      {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
    </span>
  );
}

/** Full screen and exit. Quiet until pointed at, so they do not distract on the TV. */
function Controls({ groupId }: { groupId: string }) {
  const toggle = () =>
    (document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen()
    ).catch(() => {});
  return (
    <div className="flex gap-1 opacity-40 transition-opacity hover:opacity-100 focus-within:opacity-100">
      <button
        className="btn-quiet text-foreground"
        onClick={toggle}
        aria-label="Full screen"
        title="Full screen"
      >
        <Icon name="expand" />
      </button>
      <Link
        href={`/groups/${groupId}`}
        className="btn-quiet text-foreground"
        aria-label="Leave TV mode"
        title="Leave TV mode"
      >
        <Icon name="close" />
      </Link>
    </div>
  );
}
