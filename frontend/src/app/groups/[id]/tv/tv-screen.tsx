"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SignedIn } from "@/components/signed-in";
import { Icon, signed } from "@/components/ui";
import { monthName, plural } from "@/lib/format";
import { bracket, justWon, openTournament, roundName, type Tournament } from "@/lib/game/tournament";
import { freshResult, tvBoard } from "@/lib/game/tv";
import type { MatchView } from "@/lib/game/types";
import { useGroupContext } from "../context";
import { GroupLoader } from "../group-screen";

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
  const { view, data, name } = useGroupContext();
  const board = tvBoard(view);
  // A tournament takes over the big panel and the right-hand column while it is on.
  const tournament = openTournament(data.tournaments);
  const knockout = tournament ? bracket(tournament, data.matches) : null;
  const champion = tournament ? null : justWon(data.tournaments, new Date().toISOString());
  const team = (ids: string[]) => ids.map(name).join(" + ");
  const flash = useFullTime(view.matches[0]);
  useWakeLock();

  return (
    <div className="fixed inset-0 overflow-x-hidden overflow-y-auto bg-[#15100c] text-white lg:overflow-hidden">
      <div className="hero-bg opacity-40" aria-hidden />
      <div className="relative flex min-h-full flex-col gap-[2.5vh] p-5 lg:h-full lg:p-[4vh]">
        <header className="flex items-center gap-2 sm:gap-4">
          <h1 className="display min-w-0 truncate text-[clamp(1.5rem,3.5vh,3rem)]">{view.name}</h1>
          {view.session && <span className="tag border-accent text-[clamp(0.7rem,1.4vh,1rem)] text-orange-400">Live</span>}
          {board.mode && <span className="hidden text-[clamp(0.9rem,2vh,1.5rem)] text-white/60 sm:inline">{board.mode}</span>}
          <span className="flex-1" />
          <Clock />
          <Controls groupId={view.id} />
        </header>

        <main className="grid flex-1 gap-[3vh] lg:min-h-0 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-[3vh] lg:min-h-0">
            <section className="flex flex-1 flex-col justify-center rounded-[4vh] border border-white/10 bg-white/[0.04] p-6 lg:min-h-0 lg:p-[4vh]">
              {tournament && knockout?.next ? (
                <div key={`${knockout.next.round}:${knockout.next.pos}`} className="animate-slide-in flex flex-col gap-[2vh]">
                  <span className="label text-[clamp(0.8rem,1.8vh,1.25rem)] text-orange-400">
                    🏆 {tournament.name} · {roundName(knockout.next.round, knockout.rounds.length)}
                  </span>
                  <p className="display text-[clamp(2.25rem,min(9vh,10vw),8rem)]">
                    {name(knockout.next.a!)} <span className="text-white/40 italic">v</span> <span className="glow">{name(knockout.next.b!)}</span>
                  </p>
                  <p className="text-[clamp(1rem,2.4vh,1.75rem)] text-white/60">{tournament.halfLength} minute halves · a draw goes to penalties</p>
                </div>
              ) : champion && board.state !== "playing" ? (
                <div className="animate-slide-in flex flex-col gap-[2vh]">
                  <span className="label text-[clamp(0.8rem,1.8vh,1.25rem)] text-amber-400">Champion · {champion.name}</span>
                  <p className="display text-[clamp(2.5rem,min(11vh,12vw),9rem)]">
                    🏆 <span className="glow">{name(bracket(champion, data.matches).champion!)}</span>
                  </p>
                </div>
              ) : board.state === "playing" && board.nowPlaying ? (
                <div key={[...board.nowPlaying.sideA, ...board.nowPlaying.sideB].join()} className="animate-slide-in flex flex-col gap-[2vh]">
                  <span className="label text-[clamp(0.8rem,1.8vh,1.25rem)] text-white/50">Now playing</span>
                  <p className="display text-[clamp(2.25rem,min(9vh,10vw),8rem)]">
                    {team(board.nowPlaying.sideA)} <span className="text-white/40 italic">v</span>{" "}
                    <span className="glow">{team(board.nowPlaying.sideB)}</span>
                  </p>
                  <p className="text-[clamp(1rem,2.4vh,1.75rem)] text-white/60">
                    {view.defaultHalfLength} minute halves
                    {board.winStreak >= 1 && ` · ${name(board.nowPlaying.sideA[0])} is on ${plural(board.winStreak, "win")} in a row`}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-[2vh]">
                  <p className="display text-[clamp(2rem,7vh,6rem)]">
                    {board.state === "roundRobinDone" ? "Round robin done" : board.state === "needPlayers" ? "Waiting for players" : "No game on"}
                  </p>
                  <p className="text-[clamp(1rem,2.4vh,1.75rem)] text-white/60">
                    {board.state === "roundRobinDone"
                      ? "Everyone has played everyone."
                      : board.state === "needPlayers"
                        ? `Tick at least ${board.size * 2} players who are here, on a phone.`
                        : "Start tonight's session on a phone, and this screen follows along."}
                  </p>
                </div>
              )}
            </section>

            {!tournament && board.queue.length > 0 && (
              <section className="flex flex-col gap-[1.5vh]">
                <h2 className="label text-[clamp(0.8rem,1.8vh,1.25rem)] text-white/50">Next up</h2>
                <ol className="flex flex-wrap gap-[1.2vh]">
                  {board.queue.slice(0, 8).map((w, i) => (
                    <li
                      key={w.playerId}
                      className="flex items-center gap-[1vh] rounded-full bg-white/[0.07] py-[0.8vh] pr-[2.2vh] pl-[0.8vh] text-[clamp(1rem,2.6vh,2rem)] font-bold"
                    >
                      <span className="grid size-[4.5vh] min-h-7 min-w-7 place-items-center rounded-full bg-white/10 text-[0.7em] text-white/70">{i + 1}</span>
                      {name(w.playerId)}
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {board.results.length > 0 && (
              <section className="flex flex-col gap-[1.5vh]">
                <h2 className="label text-[clamp(0.8rem,1.8vh,1.25rem)] text-white/50">{view.session ? "Tonight" : "Last results"}</h2>
                <ul className="grid gap-[1vh] sm:grid-cols-2">
                  {board.results.map((m) => (
                    <li key={m.id} className="flex items-center gap-[1.5vh] rounded-[2vh] bg-white/[0.05] px-[2vh] py-[1.2vh] text-[clamp(0.9rem,2.2vh,1.6rem)]">
                      <span className="min-w-0 flex-1 truncate text-right font-semibold">{team(m.sideA)}</span>
                      <b className="shrink-0 tabular-nums">
                        {m.goalsA}–{m.goalsB}
                      </b>
                      <span className="min-w-0 flex-1 truncate font-semibold">{team(m.sideB)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {tournament ? (
            <TvBracket t={tournament} />
          ) : (
          <section className="hidden min-h-0 flex-col gap-[1.5vh] lg:flex">
            <h2 className="label text-[clamp(0.8rem,1.8vh,1.25rem)] text-white/50">
              {monthName(view.season)} table · {board.size === 1 ? "1v1" : "2v2"}
            </h2>
            <ol className="flex min-h-0 flex-col overflow-hidden rounded-[3vh] border border-white/10 bg-white/[0.04]">
              {board.table.length === 0 && <li className="p-[3vh] text-[clamp(1rem,2.2vh,1.5rem)] text-white/60">No matches this month yet.</li>}
              {board.table.map((r, i) => (
                <li
                  key={r.playerId}
                  className={`flex items-center gap-[2vh] border-white/[0.06] px-[2.5vh] py-[1.4vh] text-[clamp(1rem,2.5vh,1.9rem)] not-first:border-t ${i === 0 && r.ranked ? "bg-gradient-to-r from-amber-500/20 to-transparent" : ""}`}
                >
                  <span className="w-[3ch] shrink-0 font-black text-white/50 tabular-nums">{r.ranked ? i + 1 : "–"}</span>
                  <span className="min-w-0 flex-1 truncate font-bold">{name(r.playerId)}</span>
                  {r.tonight !== 0 && (
                    <span className={`text-[0.7em] font-bold tabular-nums ${r.tonight > 0 ? "text-green-400" : "text-red-400"}`}>{signed(Math.round(r.tonight))}</span>
                  )}
                  <span className="text-[0.7em] text-white/50 tabular-nums">
                    {r.won}-{r.drawn}-{r.lost}
                  </span>
                  <span className="w-[4ch] text-right font-black tabular-nums">{Math.round(r.rating)}</span>
                </li>
              ))}
            </ol>
            <p className="text-[clamp(0.8rem,1.7vh,1.2rem)] text-white/40">– fewer than 3 matches. Ratings start at 1000 each month.</p>
          </section>
          )}
        </main>
      </div>

      {flash && <FullTime match={flash} team={team} />}
    </div>
  );
}

/** The knockout, round by round, in the right-hand column. */
function TvBracket({ t }: { t: Tournament }) {
  const { data, name } = useGroupContext();
  const b = bracket(t, data.matches);
  // Rounds still being played and the ones after; finished early rounds make room on a big bracket.
  const from = Math.max(0, b.rounds.findIndex((row) => row.some((m) => !m.bye && !m.match)));
  return (
    <section className="hidden min-h-0 flex-col gap-[1.5vh] overflow-hidden lg:flex">
      <h2 className="label text-[clamp(0.8rem,1.8vh,1.25rem)] text-white/50">🏆 {t.name}</h2>
      <div className="flex min-h-0 flex-col gap-[2vh] overflow-hidden">
        {b.rounds.slice(from).map((row, i) => (
          <div key={from + i} className="flex flex-col gap-[0.8vh]">
            <h3 className="text-[clamp(0.8rem,1.8vh,1.25rem)] font-bold text-white/60">{roundName(from + i, b.rounds.length)}</h3>
            <ul className="grid gap-[0.8vh]">
              {row
                .filter((m) => !m.bye)
                .map((m) => (
                  <li
                    key={m.pos}
                    className={`flex items-center gap-[1.5vh] rounded-[1.6vh] px-[2vh] py-[1vh] text-[clamp(0.9rem,2.2vh,1.6rem)] ${b.next === m ? "bg-orange-500/20 ring-1 ring-orange-400/60" : "bg-white/[0.05]"}`}
                  >
                    <span className={`min-w-0 flex-1 truncate ${m.winner && m.winner !== m.a ? "text-white/40" : "font-semibold"}`}>{m.a ? name(m.a) : "…"}</span>
                    <b className="shrink-0 tabular-nums">{m.match ? `${m.match.goalsA}–${m.match.goalsB}${m.match.penaltyWinner ? " p" : ""}` : "v"}</b>
                    <span className={`min-w-0 flex-1 truncate text-right ${m.winner && m.winner !== m.b ? "text-white/40" : "font-semibold"}`}>{m.b ? name(m.b) : "…"}</span>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** A new result fills the screen for a few seconds. */
function FullTime({ match, team }: { match: MatchView; team: (ids: string[]) => string }) {
  const winA = match.goalsA > match.goalsB || match.penaltyWinner === "a";
  const winB = match.goalsB > match.goalsA || match.penaltyWinner === "b";
  const change = Math.round(match.change);
  return (
    <div className="animate-fade-in fixed inset-0 z-10 grid place-items-center bg-[#15100c]/95 p-[6vh]" role="status" aria-live="polite">
      <div className="animate-slide-in flex flex-col items-center gap-[3vh] text-center">
        <span className="label text-[clamp(1rem,2.5vh,2rem)] text-orange-400">Full time</span>
        <p className="display flex flex-wrap items-center justify-center gap-x-[3vh] text-[clamp(2.5rem,9vh,8rem)]">
          <span className={winA ? "" : "text-white/50"}>{team(match.sideA)}</span>
          <span className="glow tabular-nums">
            {match.goalsA}–{match.goalsB}
          </span>
          <span className={winB ? "" : "text-white/50"}>{team(match.sideB)}</span>
        </p>
        {match.penaltyWinner && <p className="text-[clamp(1rem,2.5vh,2rem)] text-white/70">{team(match.penaltyWinner === "a" ? match.sideA : match.sideB)} won on penalties</p>}
        {change !== 0 && (
          <p className="text-[clamp(1rem,2.8vh,2.2rem)] font-bold">
            <span className="text-green-400">
              {team(change > 0 ? match.sideA : match.sideB)} {signed(Math.abs(change))}
            </span>
            <span className="text-white/40"> · </span>
            <span className="text-red-400">
              {team(change > 0 ? match.sideB : match.sideA)} {signed(-Math.abs(change))}
            </span>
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
    <span className="hidden text-[clamp(1rem,3vh,2.5rem)] font-black whitespace-nowrap text-white/80 tabular-nums sm:inline">
      {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
    </span>
  );
}

/** Full screen and exit. Quiet until pointed at, so they do not distract on the TV. */
function Controls({ groupId }: { groupId: string }) {
  const toggle = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  return (
    <div className="flex gap-1 opacity-40 transition-opacity hover:opacity-100 focus-within:opacity-100">
      <button className="btn-quiet text-white" onClick={toggle} aria-label="Full screen" title="Full screen">
        <Icon name="expand" />
      </button>
      <Link href={`/groups/${groupId}`} className="btn-quiet text-white" aria-label="Leave TV mode" title="Leave TV mode">
        <Icon name="close" />
      </Link>
    </div>
  );
}
