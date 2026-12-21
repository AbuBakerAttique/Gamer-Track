// "Ready to play" for groups playing online (PLAN.md flow 7). A player is ready for 3 hours
// or until they switch it off. The suggested opponent is the ready player closest in 1v1
// season rating, skipping whoever you played last (owner's answer, 21 December 2026).
import { byTime, sizeOf } from "./rankings";
import type { GroupData } from "./types";

export function readyPlayers(data: GroupData, now: string) {
  return data.players
    .filter((p) => !p.removedAt && p.userId && p.readyUntil && Date.parse(p.readyUntil) > Date.parse(now))
    .map((p) => ({ playerId: p.id, until: p.readyUntil! }))
    .sort((x, y) => y.until.localeCompare(x.until));
}

export function readyOpponent(
  data: GroupData,
  me: string,
  now: string,
  rating: (id: string) => number,
  name: (id: string) => string,
): { playerId: string; reason: string } | null {
  const ready = readyPlayers(data, now).map((r) => r.playerId);
  if (!ready.includes(me)) return null;
  const others = ready.filter((id) => id !== me);
  if (!others.length) return null;
  const last = [...data.matches].filter((m) => sizeOf(m) === 1 && (m.sideA.includes(me) || m.sideB.includes(me))).sort(byTime).at(-1);
  const lastOpponent = last ? (last.sideA.includes(me) ? last.sideB[0] : last.sideA[0]) : null;
  const pool = others.length > 1 ? others.filter((id) => id !== lastOpponent) : others;
  const mine = rating(me);
  const pick = [...pool].sort((x, y) => Math.abs(rating(x) - mine) - Math.abs(rating(y) - mine) || x.localeCompare(y))[0];
  const gap = Math.round(Math.abs(rating(pick) - mine));
  const skipped = pool.length < others.length ? `, and you played ${name(lastOpponent!)} last` : "";
  return { playerId: pick, reason: `${name(pick)} is ready and closest to your rating (${gap} apart)${skipped}.` };
}
