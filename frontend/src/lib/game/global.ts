// Global play (PLAN.md "Global (phase 2)"). The global rating is separate from group
// ratings and counts confirmed challenge results plus confirmed group 1v1 games between two
// account holders (the database supplies both, see gn_global_results). Only the first 3
// confirmed results between the same two players in a calendar month count (owner's
// answer, 21 December 2026). A rating is provisional for its first 10 counted matches.
import { adjusted, goalPointsFor } from "./rankings";

export type GlobalPlayer = { id: string; username: string; country: string };
export type GlobalMatch = {
  id: string;
  a: string;
  b: string;
  goalsA: number;
  goalsB: number;
  halfLength: number;
  confirmedAt: string;
  /** Group games only: who won a shootout after a draw. */
  penalty?: "a" | "b" | null;
};
export type GlobalData = { players: GlobalPlayer[]; matches: GlobalMatch[] };

export type MyGlobal = { publicProfile: boolean; country: string; psnId: string; adult: boolean };

export type Challenge = {
  id: string;
  /** The caller sent it. */
  mine: boolean;
  other: string;
  status: "pending" | "accepted" | "declined" | "cancelled" | "expired" | "done";
  halfLength: number;
  createdAt: string;
  /** The other player's PSN ID, once accepted. */
  psnId: string | null;
  myGoals: number | null;
  theirGoals: number | null;
  enteredByMe: boolean;
  confirmedAt: string | null;
  /**
   * When the open stage ends by itself: an unanswered or unplayed challenge expires 7 days on,
   * and an entered score counts 48 hours on unless it is sent back. Null once closed.
   */
  deadline: string | null;
};

/** "3 days", "5 hours", "less than an hour": how long until a challenge deadline. */
export function timeLeft(deadline: string, now: string): string {
  const hours = Math.floor((Date.parse(deadline) - Date.parse(now)) / 3_600_000);
  if (hours >= 48) return `${Math.floor(hours / 24)} days`;
  if (hours >= 2) return `${hours} hours`;
  if (hours >= 1) return "1 hour";
  return "less than an hour";
}

export const PAIR_LIMIT = 3;
export const PROVISIONAL_UNTIL = 10;
const START = 1000;
const K = 32;

export type GlobalRow = {
  id: string;
  username: string;
  country: string;
  rating: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  /** Goal points, as in a group's Goal Points table: win 3, draw 1 (2 with a shootout win), plus 1 per adjusted goal. Rounded. */
  points: number;
  provisional: boolean;
};

/** Results that count: per pair and calendar month (UTC), the first 3 confirmed. */
export function countedMatches(matches: GlobalMatch[]): GlobalMatch[] {
  const seen = new Map<string, number>();
  return [...matches]
    .sort((x, y) => x.confirmedAt.localeCompare(y.confirmedAt) || x.id.localeCompare(y.id))
    .filter((m) => {
      const key = `${[m.a, m.b].sort().join("+")}|${m.confirmedAt.slice(0, 7)}`;
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      return n <= PAIR_LIMIT;
    });
}

/** Ratings for everyone with a counted result; the table lists public players only. */
export function globalTable(data: GlobalData): GlobalRow[] {
  const rows = new Map<string, Omit<GlobalRow, "username" | "country" | "provisional">>();
  const row = (id: string) => {
    if (!rows.has(id)) rows.set(id, { id, rating: START, played: 0, won: 0, drawn: 0, lost: 0, points: 0 });
    return rows.get(id)!;
  };
  for (const m of countedMatches(data.matches)) {
    const a = row(m.a);
    const b = row(m.b);
    const score = m.goalsA > m.goalsB ? 1 : m.goalsA < m.goalsB ? 0 : 0.5;
    const margin = Math.abs(adjusted(m.goalsA, m.halfLength) - adjusted(m.goalsB, m.halfLength));
    const factor = margin >= 3 ? 1.5 : margin >= 2 ? 1.25 : 1;
    const expected = 1 / (1 + 10 ** ((b.rating - a.rating) / 400));
    const change = K * factor * (score - expected);
    a.rating += change;
    b.rating -= change;
    const pens = score === 0.5 ? (m.penalty ?? null) : null;
    for (const [r, s, goals, side] of [[a, score, m.goalsA, "a"], [b, 1 - score, m.goalsB, "b"]] as const) {
      r.played += 1;
      r.points += goalPointsFor(s, adjusted(goals, m.halfLength), pens === side);
      if (s === 1) r.won += 1;
      else if (s === 0) r.lost += 1;
      else r.drawn += 1;
    }
  }
  return data.players
    .map((p) => {
      const r = rows.get(p.id) ?? { id: p.id, rating: START, played: 0, won: 0, drawn: 0, lost: 0, points: 0 };
      return { ...r, rating: Math.round(r.rating), points: Math.round(r.points), username: p.username, country: p.country, provisional: r.played < PROVISIONAL_UNTIL };
    })
    .sort(
      (x, y) =>
        // Ranked players (10 or more games) first, by rating. Then players still in their first 10, by points,
        // so someone who has played sits above someone who has not; then those with no games yet.
        Number(x.provisional) - Number(y.provisional) ||
        (x.provisional ? Number(x.played === 0) - Number(y.played === 0) || y.points - x.points : 0) ||
        y.rating - x.rating ||
        y.played - x.played ||
        x.username.localeCompare(y.username),
    );
}
