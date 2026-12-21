import type { Match, Player, Row } from "./types.js";

const START = 1000;
const K = 32;

export const adjusted = (goals: number, halfLength: number) => (goals * 4) / halfLength;

const marginFactor = (diff: number) => (diff >= 3 ? 1.5 : diff >= 2 ? 1.25 : 1);

/** Everything is worked out from match history, so deleting a match recalculates it. */
export function rankings(players: Player[], matches: Match[], size: 1 | 2): Row[] {
  const rows = new Map<string, Row>(
    players.map((p) => [
      p.id,
      { playerId: p.id, rating: START, goalPoints: 0, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, adjustedDiff: 0 },
    ]),
  );

  for (const match of matches) {
    if (match.sideA.length !== size) continue;
    const a = match.sideA.map((id) => rows.get(id)!);
    const b = match.sideB.map((id) => rows.get(id)!);
    const average = (side: Row[]) => side.reduce((sum, r) => sum + r.rating, 0) / side.length;

    const adjA = adjusted(match.goalsA, match.halfLength);
    const adjB = adjusted(match.goalsB, match.halfLength);
    const score = match.goalsA > match.goalsB ? 1 : match.goalsA < match.goalsB ? 0 : 0.5;
    const expected = 1 / (1 + 10 ** ((average(b) - average(a)) / 400));
    const change = K * marginFactor(Math.abs(adjA - adjB)) * (score - expected);

    const apply = (side: Row[], result: number, delta: number, gf: number, ga: number, adjF: number, adjG: number) => {
      for (const row of side) {
        row.rating += delta;
        row.played += 1;
        if (result === 1) row.won += 1;
        else if (result === 0) row.lost += 1;
        else row.drawn += 1;
        row.goalPoints += (result === 1 ? 3 : result === 0.5 ? 1 : 0) + adjF;
        row.goalsFor += gf;
        row.goalsAgainst += ga;
        row.adjustedDiff += adjF - adjG;
      }
    };
    apply(a, score, change, match.goalsA, match.goalsB, adjA, adjB);
    apply(b, 1 - score, -change, match.goalsB, match.goalsA, adjB, adjA);
  }

  return [...rows.values()].sort((x, y) => y.rating - x.rating);
}
