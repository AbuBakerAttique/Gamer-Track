// TV mode: what the big screen shows on game night, worked out from the group view.
import { linesOf, type ChainGame, type ChainState } from "./chain";
import { oneList } from "./rankings";
import type {
  GroupView,
  MatchView,
  Mode,
  Row,
  Size,
  Suggestion,
} from "./types";

export const MODE_LABEL: Record<Mode, string> = {
  winner: "Winner stays on",
  fair: "Fair rotation",
  round_robin: "Round robin",
  random: "Random",
};

export type TvBoard = {
  /** What the main panel shows. */
  state: "playing" | "roundRobinDone" | "needPlayers" | "noSession";
  size: Size;
  /** "Winner stays on · 1v1", or null with no session. */
  mode: string | null;
  nowPlaying: Suggestion | null;
  /** The current winner's run, in winner stays on. */
  winStreak: number;
  /** Who is next, in order, after the players in the current match. */
  queue: GroupView["waiting"];
  /** Tonight's results, newest first; with no session, the group's last few. */
  results: MatchView[];
  /** This month's table for the size being played, by rating; rank is null under 3 matches. */
  table: (Row & { rank: number | null })[];
};

export const TV_TABLE_ROWS = 10;
export const TV_RESULTS = 6;

export function tvBoard(view: GroupView): TvBoard {
  const session = view.session;
  const size: Size = session?.size ?? 1;
  const key = size === 1 ? "1v1" : "2v2";
  const table = view.tables.season[key];
  const s = view.suggestion;
  const state: TvBoard["state"] = !session
    ? "noSession"
    : s
      ? "playing"
      : view.roundRobinDone
        ? "roundRobinDone"
        : "needPlayers";
  return {
    state,
    size,
    mode: session ? `${MODE_LABEL[session.mode]} · ${key}` : null,
    nowPlaying: session ? s : null,
    winStreak:
      s && session?.mode === "winner"
        ? (view.streaks[s.sideA[0]]?.[key]?.win ?? 0)
        : 0,
    queue: session ? view.waiting : [],
    results: (session
      ? view.matches.filter((m) => m.sessionId === session.id)
      : view.matches
    ).slice(0, TV_RESULTS),
    table: oneList(table).slice(0, TV_TABLE_ROWS),
  };
}

/**
 * The result to show full screen for a moment: the newest result, when it is newer than the
 * one shown before. Not on first load, and not when a result is deleted or edited.
 */
export function freshResult(
  previous: MatchView | undefined,
  latest: MatchView | undefined,
): MatchView | null {
  if (!latest || !previous || latest.id === previous.id) return null;
  return latest.playedAt > previous.playedAt ? latest : null;
}

/** A Chain Five game the TV shows: one being played now, or null. */
export function tvChain(
  chain: ChainState | null | undefined,
): ChainGame | null {
  return chain?.game.status === "playing" ? chain.game : null;
}

/** Lines each team has made, by team number: the Chain Five score. */
export const chainScore = (game: ChainGame) =>
  Array.from({ length: game.teams }, (_, t) => linesOf(game, t));

/**
 * What to show full screen when a Chain Five game moves on: a team just made a line, or won. Only for
 * the same game seen before, so opening the TV mid-game or starting a new game shows nothing.
 */
export function chainMoment(
  previous: ChainGame | null | undefined,
  latest: ChainGame | null | undefined,
): { kind: "line" | "win"; team: number } | null {
  if (!previous || !latest || previous.id !== latest.id) return null;
  if (latest.winner !== null && previous.winner === null)
    return { kind: "win", team: latest.winner };
  if (latest.lines.length > previous.lines.length)
    return { kind: "line", team: latest.lines[latest.lines.length - 1].team };
  return null;
}
