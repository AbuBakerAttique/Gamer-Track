// Confirmation and disputes (PLAN.md "Matches"). A match counts at once; it is unconfirmed
// until an opponent confirms it, and confirms itself 24 hours after it was played.
// A disputed match is left out of ratings until an admin settles it.
import type { GroupData, Match } from "./types";

export const CONFIRM_AFTER_MS = 24 * 60 * 60 * 1000;

/** A match can be disputed for this long after it was played. The database checks the same. */
export const DISPUTE_DAYS = 7;
const DISPUTE_FOR_MS = DISPUTE_DAYS * 24 * 60 * 60 * 1000;

export type MatchStatus = "confirmed" | "unconfirmed" | "disputed";

export function matchStatus(m: Match, now: string): MatchStatus {
  if (m.disputedAt) return "disputed";
  if (m.confirmedAt) return "confirmed";
  return Date.parse(now) - Date.parse(m.playedAt) >= CONFIRM_AFTER_MS ? "confirmed" : "unconfirmed";
}

/** Matches that count for ratings, tables, streaks and badges. */
export const counts = (m: Match) => !m.disputedAt;

/** The same group with disputed matches left out, for everything worked out from results. */
export const countable = (data: GroupData): GroupData => ({ ...data, matches: data.matches.filter(counts) });

/**
 * Whether a user may confirm a match: they play in it, on the other side from whoever entered
 * it (any side when the person who entered it did not play). The database checks the same.
 */
export function canConfirm(data: GroupData, m: Match, userId: string, now: string): boolean {
  if (matchStatus(m, now) !== "unconfirmed") return false;
  const me = data.players.find((p) => p.userId === userId && !p.removedAt);
  if (!me || ![...m.sideA, ...m.sideB].includes(me.id) || m.createdBy === userId) return false;
  const creator = data.players.find((p) => p.userId && p.userId === m.createdBy);
  if (creator && m.sideA.includes(creator.id) && m.sideA.includes(me.id)) return false;
  if (creator && m.sideB.includes(creator.id) && m.sideB.includes(me.id)) return false;
  return true;
}

/** Any player in the match with an account may dispute it, once, within DISPUTE_DAYS of playing. */
export function canDispute(data: GroupData, m: Match, userId: string, now: string): boolean {
  if (m.disputedAt) return false;
  if (Date.parse(now) - Date.parse(m.playedAt) > DISPUTE_FOR_MS) return false;
  const me = data.players.find((p) => p.userId === userId && !p.removedAt);
  return !!me && [...m.sideA, ...m.sideB].includes(me.id);
}
