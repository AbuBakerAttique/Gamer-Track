import { byTime, resultOf, sizeOf } from "./rankings";
import type { Match, Size, StreakSet, Streaks } from "./types";

/** Week number since 1970, weeks starting on Monday, in UTC. */
export const weekOf = (iso: string) => Math.floor((Math.floor(Date.parse(iso) / 86_400_000) + 3) / 7);

/** Result for one player in a match: 1 win, 0.5 draw, 0 loss, null if they did not play. */
export function resultFor(m: Match, playerId: string): 1 | 0.5 | 0 | null {
  const r = resultOf(m);
  if (m.sideA.includes(playerId)) return r;
  if (m.sideB.includes(playerId)) return (1 - r) as 1 | 0.5 | 0;
  return null;
}

/** Current and best run of consecutive weeks in `weeks`, counting this week or last week as current. */
export function weeklyRun(weeks: Set<number>, now: string) {
  const sorted = [...weeks].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  for (let i = 0; i < sorted.length; i++) {
    run = i > 0 && sorted[i] === sorted[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  const thisWeek = weekOf(now);
  let start = weeks.has(thisWeek) ? thisWeek : weeks.has(thisWeek - 1) ? thisWeek - 1 : null;
  let current = 0;
  while (start !== null && weeks.has(start)) {
    current += 1;
    start -= 1;
  }
  return { current, best };
}

export function streakSet(matches: Match[], playerId: string, size: Size, now: string): StreakSet {
  const mine = matches.filter((m) => sizeOf(m) === size && resultFor(m, playerId) !== null).sort(byTime);
  let win = 0;
  let unbeaten = 0;
  let bestWin = 0;
  let bestUnbeaten = 0;
  for (const m of mine) {
    const r = resultFor(m, playerId)!;
    win = r === 1 ? win + 1 : 0;
    unbeaten = r === 0 ? 0 : unbeaten + 1;
    bestWin = Math.max(bestWin, win);
    bestUnbeaten = Math.max(bestUnbeaten, unbeaten);
  }
  const weekly = weeklyRun(new Set(mine.map((m) => weekOf(m.playedAt))), now);
  return { win, unbeaten, weekly: weekly.current, bestWin, bestUnbeaten, bestWeekly: weekly.best };
}

/** 1v1 and 2v2 streaks are counted separately, like the ratings. */
export const streaksFor = (matches: Match[], playerId: string, now: string): Streaks => ({
  "1v1": streakSet(matches, playerId, 1, now),
  "2v2": streakSet(matches, playerId, 2, now),
});

/** Weeks in a row in which the group played at least one match. */
export const groupWeekly = (matches: Match[], now: string) =>
  weeklyRun(new Set(matches.map((m) => weekOf(m.playedAt))), now).current;

/** Longest win streak inside a set of matches (for example one season), with who holds it. */
export function longestWinStreak(matches: Match[], size: Size): { playerIds: string[]; length: number } | null {
  const runs = new Map<string, number>();
  let best = 0;
  let holders: string[] = [];
  for (const m of matches.filter((x) => sizeOf(x) === size).sort(byTime)) {
    for (const id of [...m.sideA, ...m.sideB]) {
      const run = resultFor(m, id) === 1 ? (runs.get(id) ?? 0) + 1 : 0;
      runs.set(id, run);
      if (run > best) {
        best = run;
        holders = [id];
      } else if (run === best && run > 0 && !holders.includes(id)) {
        holders.push(id);
      }
    }
  }
  return best > 0 ? { playerIds: holders, length: best } : null;
}
