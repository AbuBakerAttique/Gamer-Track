// TV mode: what the big screen shows on game night, worked out from the group view.
import type { GroupView, MatchView, Mode, Row, Size, Suggestion } from "./types";

export const MODE_LABEL: Record<Mode, string> = {
  winner: "Winner stays on",
  fair: "Fair rotation",
  round_robin: "Round robin",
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
  /** This month's table for the size being played: ranked first, then players under 3 matches. */
  table: (Row & { ranked: boolean })[];
};

export const TV_TABLE_ROWS = 10;
export const TV_RESULTS = 6;

export function tvBoard(view: GroupView): TvBoard {
  const session = view.session;
  const size: Size = session?.size ?? 1;
  const key = size === 1 ? "1v1" : "2v2";
  const table = view.tables.season[key];
  const s = view.suggestion;
  const state: TvBoard["state"] = !session ? "noSession" : s ? "playing" : view.roundRobinDone ? "roundRobinDone" : "needPlayers";
  return {
    state,
    size,
    mode: session ? `${MODE_LABEL[session.mode]} · ${key}` : null,
    nowPlaying: session ? s : null,
    winStreak: s && session?.mode === "winner" ? (view.streaks[s.sideA[0]]?.[key]?.win ?? 0) : 0,
    queue: session ? view.waiting : [],
    results: (session ? view.matches.filter((m) => m.sessionId === session.id) : view.matches).slice(0, TV_RESULTS),
    table: [...table.ranked.map((r) => ({ ...r, ranked: true })), ...table.unranked.map((r) => ({ ...r, ranked: false }))].slice(0, TV_TABLE_ROWS),
  };
}

/**
 * The result to show full screen for a moment: the newest result, when it is newer than the
 * one shown before. Not on first load, and not when a result is deleted or edited.
 */
export function freshResult(previous: MatchView | undefined, latest: MatchView | undefined): MatchView | null {
  if (!latest || !previous || latest.id === previous.id) return null;
  return latest.playedAt > previous.playedAt ? latest : null;
}
