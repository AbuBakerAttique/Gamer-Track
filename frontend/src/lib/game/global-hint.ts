// Whether a group match counts on the global table, in words, for the players in it.
// Mirrors gn_global_results in the database: a 1v1 between two players with accounts and
// public profiles, not disputed, confirmed (by the opponent, or 24 hours after it was played),
// and among the first 3 between the same two players in the month.
import { canConfirm, CONFIRM_AFTER_MS } from "./confirm";
import { PAIR_LIMIT, timeLeft } from "./global";
import type { GroupData, Match, Profile } from "./types";

export type GlobalHint = { counts: "yes" | "later" | "no"; text: string };

/** When a group match counts globally: confirmed, or 24 hours after it was played. */
const countsFrom = (m: Match) => m.confirmedAt ?? new Date(Date.parse(m.playedAt) + CONFIRM_AFTER_MS).toISOString();

/** Null for anyone who did not play in the match. */
export function globalHint(m: Match, data: GroupData, profiles: Map<string, Profile>, viewerId: string, now: string): GlobalHint | null {
  const player = (id: string) => data.players.find((p) => p.id === id);
  const me = data.players.find((p) => p.userId === viewerId && !p.removedAt);
  if (!me || ![...m.sideA, ...m.sideB].includes(me.id)) return null;
  const no = (text: string): GlobalHint => ({ counts: "no", text });

  if (m.sideA.length !== 1 || m.sideB.length !== 1) return no("2v2 games don't count on the global table.");
  const a = player(m.sideA[0]);
  const b = player(m.sideB[0]);
  const other = a?.id === me.id ? b : a;
  if (!other) return null;
  if (!other.userId) return no(`Not on the global table: ${other.name} is a guest. It counts once they join the group as ${other.name}.`);
  const mine = profiles.get(viewerId);
  const theirs = profiles.get(other.userId);
  const them = theirs ? `@${theirs.username}` : other.name;
  if (!mine?.publicProfile) return no("Not on the global table: your profile is private. Make it public on the Global page and it counts.");
  if (!theirs?.publicProfile) return no(`Not on the global table: ${them} keeps their profile private.`);
  if (m.disputedAt) return no("Not on the global table while it is disputed.");

  if (!m.confirmedAt && Date.parse(now) - Date.parse(m.playedAt) < CONFIRM_AFTER_MS) {
    const left = timeLeft(countsFrom(m), now);
    const who = canConfirm(data, m, viewerId, now) ? "you confirm it" : `${them} confirms it`;
    return { counts: "later", text: `Counts on the global table once ${who}, or by itself in ${left}.` };
  }

  // The monthly limit between the same two players, from this group's games. Online challenges
  // also count towards it; the global table has the final word.
  const pair = [me.userId, other.userId].sort().join("+");
  const month = countsFrom(m).slice(0, 7);
  const earlier = data.matches.filter((x) => {
    if (x.id === m.id || x.sideA.length !== 1 || x.sideB.length !== 1 || x.disputedAt) return false;
    const users = [player(x.sideA[0])?.userId, player(x.sideB[0])?.userId];
    if (users.some((u) => !u) || users.sort().join("+") !== pair) return false;
    const from = countsFrom(x);
    if (from.slice(0, 7) !== month || Date.parse(from) > Date.parse(now)) return false;
    return from < countsFrom(m) || (from === countsFrom(m) && x.id < m.id);
  });
  if (earlier.length >= PAIR_LIMIT) return no(`Not on the global table: only the first ${PAIR_LIMIT} games between you and ${them} each month count.`);
  return { counts: "yes", text: "Counts on the global table." };
}
