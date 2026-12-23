// Tournament night: a 1v1 knockout. The bracket is worked out from the seeds and the results,
// like the tables; the database stores only the seeds and where each match sits.
import type { Match } from "./types";

export type TournamentSlot = { matchId: string; round: number; pos: number };

export type Tournament = {
  id: string;
  groupId: string;
  name: string;
  /** Player ids, best seed first. */
  seeds: string[];
  halfLength: number;
  createdAt: string;
  endedAt: string | null;
  cancelledAt: string | null;
  slots: TournamentSlot[];
};

export type BracketMatch = {
  round: number;
  pos: number;
  /** Player ids; null while the earlier match is still to be played (or for a bye). */
  a: string | null;
  b: string | null;
  /** Round one only: one player has no opponent and goes straight through. */
  bye: boolean;
  match: Match | null;
  winner: string | null;
};

export type Bracket = {
  rounds: BracketMatch[][];
  champion: string | null;
  /** The next match to play, top of the earliest round first. Null when over. */
  next: BracketMatch | null;
};

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 32;

/** Rounds for n players: 2 -> 1, 3..4 -> 2, 5..8 -> 3, and so on. */
export const roundsFor = (n: number) => Math.max(1, Math.ceil(Math.log2(Math.max(n, 2))));

/** "Final", "Semi-final", "Quarter-final", then "Round of 16" and "Round of 32". */
export function roundName(round: number, rounds: number): string {
  const left = rounds - round;
  if (left === 1) return "Final";
  if (left === 2) return "Semi-final";
  if (left === 3) return "Quarter-final";
  return `Round of ${2 ** left}`;
}

/**
 * Seed numbers in bracket order for a bracket of `size` places, so the best seeds meet last:
 * 4 -> 1 4 2 3, 8 -> 1 8 4 5 2 7 3 6. Places with a seed above the number of players are byes.
 */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

/** The player who won: the side ahead on goals, or the penalty winner when level. */
export function winnerOf(m: Match): string | null {
  if (m.goalsA > m.goalsB) return m.sideA[0];
  if (m.goalsB > m.goalsA) return m.sideB[0];
  if (m.penaltyWinner === "a") return m.sideA[0];
  if (m.penaltyWinner === "b") return m.sideB[0];
  return null;
}

export function bracket(t: Tournament, matches: Match[]): Bracket {
  const rounds = roundsFor(t.seeds.length);
  const order = seedOrder(2 ** rounds);
  const byId = new Map(matches.map((m) => [m.id, m]));
  const at = new Map(t.slots.map((s) => [`${s.round}:${s.pos}`, byId.get(s.matchId) ?? null]));
  const seed = (n: number) => (n <= t.seeds.length ? t.seeds[n - 1] : null);

  const all: BracketMatch[][] = [];
  for (let round = 0; round < rounds; round++) {
    const count = 2 ** (rounds - 1 - round);
    const row: BracketMatch[] = [];
    for (let pos = 0; pos < count; pos++) {
      let a: string | null;
      let b: string | null;
      let bye = false;
      if (round === 0) {
        a = seed(order[pos * 2]);
        b = seed(order[pos * 2 + 1]);
        bye = !a || !b;
      } else {
        a = all[round - 1][pos * 2].winner;
        b = all[round - 1][pos * 2 + 1].winner;
      }
      const match = at.get(`${round}:${pos}`) ?? null;
      // A played match shows who actually played it (a guest may have been merged since).
      if (match) {
        a = match.sideA[0];
        b = match.sideB[0];
      }
      const winner = bye ? (a ?? b) : match ? winnerOf(match) : null;
      row.push({ round, pos, a, b, bye, match, winner });
    }
    all.push(row);
  }

  const over = !!t.cancelledAt;
  const next = over ? null : (all.flat().find((m) => !m.bye && !m.match && m.a && m.b) ?? null);
  return { rounds: all, champion: all[rounds - 1][0].winner, next };
}

/** The group's tournament going on now, if any. */
export const openTournament = (list: Tournament[]) => list.find((t) => !t.endedAt && !t.cancelledAt) ?? null;

/** A tournament won in the last 12 hours: its champion is still worth a banner. */
export function justWon(list: Tournament[], now: string): Tournament | null {
  const recent = list.filter((t) => t.endedAt && !t.cancelledAt && Date.parse(now) - Date.parse(t.endedAt) < 12 * 3_600_000);
  return recent.sort((x, y) => y.endedAt!.localeCompare(x.endedAt!))[0] ?? null;
}

/** Seeds for a new tournament: best rating first (ties keep the given order), or a random draw. */
export function seedPlayers(players: string[], how: "rating" | "random", rating: (id: string) => number, random = Math.random): string[] {
  if (how === "rating") return [...players].sort((x, y) => rating(y) - rating(x));
  const out = [...players];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
