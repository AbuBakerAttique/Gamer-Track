import { rankings } from "./rankings.js";
import type { Group, Match, Suggestion } from "./types.js";

export const WIN_LIMIT = 3;

const winnersOf = (m: Match) =>
  m.goalsA > m.goalsB ? m.sideA : m.goalsB > m.goalsA ? m.sideB : null;

const sameTeam = (x: string[], y: string[]) => x.length === y.length && x.every((id) => y.includes(id));

export function suggest(group: Group): Suggestion | null {
  const session = group.session;
  if (!session || session.present.length < session.size * 2) return null;

  const { present, size, mode } = session;
  const played = group.matches.filter((m) => m.sessionId === session.id);
  const inMatch = (m: Match, id: string) => m.sideA.includes(id) || m.sideB.includes(id);
  const count = (id: string) => played.filter((m) => inMatch(m, id)).length;
  const lastIndex = (id: string) => played.map((m) => inMatch(m, id)).lastIndexOf(true);
  const name = (id: string) => group.players.find((p) => p.id === id)!.name;

  const waiting = (exclude: string[]) =>
    present
      .filter((id) => !exclude.includes(id))
      .sort(
        (x, y) =>
          (mode === "fair" ? count(x) - count(y) : 0) ||
          lastIndex(x) - lastIndex(y) ||
          present.indexOf(x) - present.indexOf(y),
      );

  const last = played.at(-1);
  const winners = last && winnersOf(last);
  if (mode === "winner" && winners && winners.length === size && winners.every((id) => present.includes(id))) {
    let streak = 0;
    for (let i = played.length - 1; i >= 0; i--) {
      const w = winnersOf(played[i]);
      if (!w || !sameTeam(w, winners)) break;
      streak += 1;
    }
    const challengers = waiting(winners).slice(0, size);
    if (streak < WIN_LIMIT && challengers.length === size) {
      return { sideA: winners, sideB: challengers, reason: `${winners.map(name).join(" & ")} won and stay on.` };
    }
  }

  // After the win limit, the winners sit this one out if enough others are waiting.
  const resting = mode === "winner" && winners && present.length - winners.length >= size * 2 ? winners : [];
  const order = waiting(resting);
  const picked = order.slice(0, size * 2);
  const reason = `${name(picked[0])} is next: waited longest.`;

  if (size === 1) {
    let [first, second] = picked;
    const rematch = last && inMatch(last, first) && inMatch(last, second);
    if (rematch && order[2]) second = order[2];
    return { sideA: [first], sideB: [second], reason };
  }

  const rating = new Map(rankings(group.players, group.matches, 2).map((r) => [r.playerId, r.rating]));
  const [a, b, c, d] = picked;
  const splits: [string[], string[]][] = [[[a, b], [c, d]], [[a, c], [b, d]], [[a, d], [b, c]]];
  const gap = ([x, y]: [string[], string[]]) =>
    Math.abs(x.reduce((s, id) => s + rating.get(id)!, 0) - y.reduce((s, id) => s + rating.get(id)!, 0));
  const [sideA, sideB] = splits.sort((x, y) => gap(x) - gap(y))[0];
  return { sideA, sideB, reason: `${reason} Teams are split to be as even as possible.` };
}
