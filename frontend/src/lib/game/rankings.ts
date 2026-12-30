import type { Match, Row, Size, Table } from "./types";

/** Everyone starts each season on 0: a win takes you above it, a loss below (owner, 24 December 2026). */
export const START = 0;
export const RANKED_AFTER = 3;

export const adjusted = (goals: number, halfLength: number) => (goals * 4) / halfLength;

/** Goal Points for one side: win 3, draw 1, loss 0, plus 1 per adjusted goal, plus 1 for winning a shootout after a draw. */
export const goalPointsFor = (result: number, adjustedGoals: number, wonShootout: boolean) =>
  (result === 1 ? 3 : result === 0.5 ? 1 + (wonShootout ? 1 : 0) : 0) + adjustedGoals;

/**
 * Rating points from one match for one side (owner, 25 December 2026): +5 for every goal scored,
 * +10 more for a win and -10 for a loss. Conceding costs nothing, and a draw (shootouts included) is
 * just the goals. So a 3-1 win is +25 for the winners and -5 for the losers.
 */
export const POINTS_PER_GOAL = 5;
export const WIN_BONUS = 10;
export const LOSS_PENALTY = 10;
export const goalChange = (goalsFor: number, goalsAgainst: number) =>
  goalsFor * POINTS_PER_GOAL + (goalsFor > goalsAgainst ? WIN_BONUS : goalsFor < goalsAgainst ? -LOSS_PENALTY : 0);

export const resultOf = (m: Match): 1 | 0.5 | 0 => (m.goalsA > m.goalsB ? 1 : m.goalsA < m.goalsB ? 0 : 0.5);

export const sizeOf = (m: Match): Size => (m.sideA.length === 2 ? 2 : 1);

/** Season = calendar month of the match, in UTC, as "YYYY-MM". */
export const seasonOf = (playedAt: string) => new Date(playedAt).toISOString().slice(0, 7);

export const byTime = (x: Match, y: Match) => x.playedAt.localeCompare(y.playedAt) || x.id.localeCompare(y.id);

const emptyRow = (playerId: string): Row => ({
  playerId,
  rating: START,
  goalPoints: 0,
  played: 0,
  won: 0,
  drawn: 0,
  lost: 0,
  goalsFor: 0,
  goalsAgainst: 0,
  adjustedFor: 0,
  adjustedAgainst: 0,
  adjustedDiff: 0,
  tonight: 0,
});

export type Replay = {
  rows: Map<string, Row>;
  /** Match id -> rating change for side A. */
  changes: Map<string, number>;
  /** Match id -> rating change for side B (not the opposite of side A's: both can gain). */
  changesB: Map<string, number>;
  /** Match id -> average rating of side A and side B before the match. */
  before: Map<string, [number, number]>;
};

/**
 * Everything is worked out from match history, in time order, so editing or deleting a
 * match recalculates it. Pass the matches of one season for a season table.
 */
export function replay(playerIds: string[], matches: Match[], size: Size, sessionId: string | null = null): Replay {
  const rows = new Map(playerIds.map((id) => [id, emptyRow(id)]));
  const changes = new Map<string, number>();
  const changesB = new Map<string, number>();
  const before = new Map<string, [number, number]>();
  const row = (id: string) => {
    if (!rows.has(id)) rows.set(id, emptyRow(id));
    return rows.get(id)!;
  };

  for (const match of [...matches].sort(byTime)) {
    if (sizeOf(match) !== size) continue;
    const a = match.sideA.map(row);
    const b = match.sideB.map(row);
    const average = (side: Row[]) => side.reduce((sum, r) => sum + r.rating, 0) / side.length;

    const adjA = adjusted(match.goalsA, match.halfLength);
    const adjB = adjusted(match.goalsB, match.halfLength);
    const score = resultOf(match);
    const ratingA = average(a);
    const ratingB = average(b);
    const change = goalChange(match.goalsA, match.goalsB);
    const changeB = goalChange(match.goalsB, match.goalsA);
    changes.set(match.id, change);
    changesB.set(match.id, changeB);
    before.set(match.id, [ratingA, ratingB]);
    const tonight = sessionId !== null && match.sessionId === sessionId;

    const apply = (side: Row[], result: number, delta: number, gf: number, ga: number, adjF: number, adjG: number, pens: boolean) => {
      for (const r of side) {
        r.rating += delta;
        if (tonight) r.tonight += delta;
        r.played += 1;
        if (result === 1) r.won += 1;
        else if (result === 0) r.lost += 1;
        else r.drawn += 1;
        r.goalPoints += goalPointsFor(result, adjF, pens);
        r.goalsFor += gf;
        r.goalsAgainst += ga;
        r.adjustedFor += adjF;
        r.adjustedAgainst += adjG;
        r.adjustedDiff += adjF - adjG;
      }
    };
    // A shootout only counts after a draw, and only for Goal Points (owner, 22 December 2026). Ratings treat it as a draw.
    const pens = score === 0.5 ? match.penaltyWinner : null;
    apply(a, score, change, match.goalsA, match.goalsB, adjA, adjB, pens === "a");
    apply(b, 1 - score, changeB, match.goalsB, match.goalsA, adjB, adjA, pens === "b");
  }
  return { rows, changes, changesB, before };
}

/** Rating table, highest first. Kept for callers that want every row in one list. */
export function rankings(players: { id: string }[], matches: Match[], size: Size): Row[] {
  return [...replay(players.map((p) => p.id), matches, size).rows.values()].sort((x, y) => y.rating - x.rating);
}

/** Splits rows into ranked (3 or more matches, by rating) and unranked (fewer, by matches played). */
export function toTable(rows: Iterable<Row>, listed: Set<string>): Table {
  const all = [...rows].filter((r) => listed.has(r.playerId));
  return {
    ranked: all.filter((r) => r.played >= RANKED_AFTER).sort((x, y) => y.rating - x.rating || y.won - x.won),
    unranked: all.filter((r) => r.played < RANKED_AFTER).sort((x, y) => y.played - x.played || y.rating - x.rating),
  };
}

/**
 * Everyone in one list, best first: by rating (or the given order), so a new player on 0 sits above
 * anyone who has dropped below 0 (owner, 24 December 2026). Only players with 3 or more matches get a
 * place number (rank); the others show without one, wherever their rating puts them.
 */
export function oneList<R extends { playerId: string; rating: number; played: number }>(
  table: { ranked: R[]; unranked: R[] },
  by: (x: R, y: R) => number = (x, y) => y.rating - x.rating,
): (R & { rank: number | null })[] {
  const places = new Map([...table.ranked].sort(by).map((r, i) => [r.playerId, i + 1]));
  return [...table.ranked, ...table.unranked]
    .sort((x, y) => by(x, y) || y.played - x.played)
    .map((r) => ({ ...r, rank: places.get(r.playerId) ?? null }));
}

/** Goal Points order: total points, then goal difference, then wins. */
export const byGoalPoints = (x: Row, y: Row) =>
  y.goalPoints - x.goalPoints || y.adjustedDiff - x.adjustedDiff || y.won - x.won;
