import { byTime, resultOf, sizeOf, type Replay } from "./rankings";
import { resultFor, streakSet } from "./streaks";
import type { EarnedBadge, Match, Row, Session, Size, Title } from "./types";

/** Golden Boot, Brick Wall and Best Duo need this many matches. */
export const TITLE_MIN = 5;

const perMatch = (total: number, r: Row) => total / r.played;

/** The single best item by `compare` (negative = x before y), or null. */
function best<T>(items: T[], compare: (x: T, y: T) => number): T | null {
  return items.length ? [...items].sort(compare)[0] : null;
}

export type TitleInput = {
  size: Size;
  /** This season's matches. */
  seasonMatches: Match[];
  /** Replay of this season's matches for this size. */
  season: Replay;
  /** Every match, for current streaks. */
  allMatches: Match[];
  /** Players who can hold a title: active players of the group. */
  listed: Set<string>;
  /** Ranked rows of the season table, best first. */
  ranked: Row[];
  banterBadges: boolean;
};

/**
 * Titles have one holder at a time (a pair for Best Duo and for a 2v2 Giant Killer).
 * Ties go to the higher season rating, unless a rule says otherwise.
 */
export function titlesFor(input: TitleInput): Title[] {
  const { size, season, listed, ranked } = input;
  const titles: Title[] = [];
  const add = (name: Title["name"], holders: string[] | null | undefined) => {
    if (holders && holders.length) titles.push({ name, size, holders });
  };
  const rows = [...season.rows.values()].filter((r) => listed.has(r.playerId) && r.played > 0);
  const byRating = (x: Row, y: Row) => y.rating - x.rating;

  add("Champion", ranked[0] && [ranked[0].playerId]);

  // On Fire: longest current win streak of 3 or more. A tie goes to the streak that started first.
  const runs = new Map<string, { length: number; since: string }>();
  for (const m of input.allMatches.filter((x) => sizeOf(x) === size).sort(byTime)) {
    for (const id of [...m.sideA, ...m.sideB]) {
      const run = runs.get(id);
      if (resultFor(m, id) === 1) runs.set(id, run && run.length > 0 ? { ...run, length: run.length + 1 } : { length: 1, since: m.playedAt });
      else runs.set(id, { length: 0, since: m.playedAt });
    }
  }
  const fire = best(
    [...runs.entries()].filter(([id, r]) => listed.has(id) && r.length >= 3),
    ([, x], [, y]) => y.length - x.length || x.since.localeCompare(y.since),
  );
  add("On Fire", fire && [fire[0]]);

  const regulars = rows.filter((r) => r.played >= TITLE_MIN);
  const boot = best(regulars, (x, y) => perMatch(y.adjustedFor, y) - perMatch(x.adjustedFor, x) || y.played - x.played || byRating(x, y));
  add("Golden Boot", boot && [boot.playerId]);
  // Top Scorer: most adjusted goals in total this season, no minimum.
  const scorer = best(
    rows.filter((r) => r.adjustedFor > 0),
    (x, y) => y.adjustedFor - x.adjustedFor || x.played - y.played || byRating(x, y),
  );
  add("Top Scorer", scorer && [scorer.playerId]);
  const wall = best(regulars, (x, y) => perMatch(x.adjustedAgainst, x) - perMatch(y.adjustedAgainst, y) || y.played - x.played || byRating(x, y));
  add("Brick Wall", wall && [wall.playerId]);

  // Giant Killer: the win against the biggest rating lead this season. A tie goes to the earlier win.
  let killer: { lead: number; holders: string[] } | null = null;
  for (const m of input.seasonMatches.filter((x) => sizeOf(x) === size).sort(byTime)) {
    const before = season.before.get(m.id);
    const r = resultOf(m);
    if (!before || r === 0.5) continue;
    const [winners, lead] = r === 1 ? [m.sideA, before[1] - before[0]] : [m.sideB, before[0] - before[1]];
    if (lead > 0 && (!killer || lead > killer.lead) && winners.every((id) => listed.has(id))) killer = { lead, holders: winners };
  }
  add("Giant Killer", killer?.holders);

  const grinder = best(rows, (x, y) => y.played - x.played || byRating(x, y));
  add("Grinder", grinder && [grinder.playerId]);

  if (size === 2) {
    // Best Duo: best win rate together, then adjusted goal difference, then most matches.
    const pairs = new Map<string, { ids: string[]; played: number; won: number; diff: number }>();
    for (const m of input.seasonMatches.filter((x) => sizeOf(x) === 2)) {
      for (const [side, result, diff] of [
        [m.sideA, resultOf(m), (m.goalsA - m.goalsB) * (4 / m.halfLength)],
        [m.sideB, 1 - resultOf(m), (m.goalsB - m.goalsA) * (4 / m.halfLength)],
      ] as const) {
        const ids = [...side].sort();
        const key = ids.join("+");
        const pair = pairs.get(key) ?? { ids, played: 0, won: 0, diff: 0 };
        pair.played += 1;
        if (result === 1) pair.won += 1;
        pair.diff += diff;
        pairs.set(key, pair);
      }
    }
    const duo = best(
      [...pairs.values()].filter((p) => p.played >= TITLE_MIN && p.ids.every((id) => listed.has(id))),
      (x, y) => y.won / y.played - x.won / x.played || y.diff - x.diff || y.played - x.played,
    );
    add("Best Duo", duo?.ids);
  }

  if (input.banterBadges && ranked.length >= 2) add("Wooden Spoon", [ranked[ranked.length - 1].playerId]);
  return titles;
}

export type Champion = { season: string; size: Size; playerId: string };

const monthName = (season: string) =>
  new Date(`${season}-01T00:00:00Z`).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** Earned badges are kept for good. Worked out from history, so edits and deletes recalculate them. */
export function earnedBadges(
  playerId: string,
  matches: Match[],
  sessions: Session[],
  champions: Champion[],
  now: string,
): EarnedBadge[] {
  const badges: EarnedBadge[] = [];
  const mine = matches.filter((m) => resultFor(m, playerId) !== null).sort(byTime);

  const won = (m: Match) => resultFor(m, playerId) === 1;
  const goalsFor = (m: Match) => (m.sideA.includes(playerId) ? m.goalsA : m.goalsB);
  const goalsAgainst = (m: Match) => (m.sideA.includes(playerId) ? m.goalsB : m.goalsA);

  if (mine.some(won)) badges.push({ name: "First Win" });
  for (const n of [5, 10, 25, 50, 100]) if (mine.length >= n) badges.push({ name: `${n} matches` });

  const sets = [streakSet(matches, playerId, 1, now), streakSet(matches, playerId, 2, now)];
  const bestWin = Math.max(...sets.map((x) => x.bestWin));
  for (const n of [3, 5, 10]) if (bestWin >= n) badges.push({ name: `${n} wins in a row` });
  if (Math.max(...sets.map((x) => x.bestUnbeaten)) >= 5) badges.push({ name: "5 unbeaten" });

  // Big scores: real goals, as shown in match history.
  if (mine.some((m) => goalsFor(m) >= 3)) badges.push({ name: "Hat-trick" });
  if (mine.some((m) => goalsFor(m) >= 5)) badges.push({ name: "Goal Fest" });
  if (mine.some((m) => won(m) && goalsFor(m) - goalsAgainst(m) >= 4)) badges.push({ name: "Thrashing" });
  const totalGoals = mine.reduce((sum, m) => sum + goalsFor(m), 0);
  for (const n of [50, 100]) if (totalGoals >= n) badges.push({ name: `${n} goals` });
  if (mine.filter((m) => sizeOf(m) === 2 && won(m)).length >= 10) badges.push({ name: "Dynamic Duo" });

  // In one session: 5 wins, or 10 matches.
  const nights = new Map<string, Match[]>();
  for (const m of mine) if (m.sessionId) nights.set(m.sessionId, [...(nights.get(m.sessionId) ?? []), m]);
  if ([...nights.values()].some((n) => n.filter(won).length >= 5)) badges.push({ name: "Big Night" });
  if ([...nights.values()].some((n) => n.length >= 10)) badges.push({ name: "Marathon" });

  // Streak Ender: was on the other side when someone's win streak of 5 or more ended.
  let ended = 0;
  for (const size of [1, 2] as const) {
    const runs = new Map<string, number>();
    for (const m of matches.filter((x) => sizeOf(x) === size).sort(byTime)) {
      const mySide = m.sideA.includes(playerId) ? "a" : m.sideB.includes(playerId) ? "b" : null;
      for (const id of [...m.sideA, ...m.sideB]) {
        const before = runs.get(id) ?? 0;
        const won = resultFor(m, id) === 1;
        const theirSide = m.sideA.includes(id) ? "a" : "b";
        if (before >= 5 && !won && mySide && mySide !== theirSide) ended += 1;
        runs.set(id, won ? before + 1 : 0);
      }
    }
  }
  if (ended > 0) badges.push({ name: "Streak Ender", detail: ended > 1 ? `${ended} times` : undefined });

  // Perfect Night: won every match of a finished session, at least 3 played.
  const perfect = sessions.filter((s) => {
    if (!s.endedAt) return false;
    const night = mine.filter((m) => m.sessionId === s.id);
    return night.length >= 3 && night.every((m) => resultFor(m, playerId) === 1);
  }).length;
  if (perfect > 0) badges.push({ name: "Perfect Night", detail: perfect > 1 ? `${perfect} times` : undefined });

  const cleanSheets = mine.filter((m) => goalsAgainst(m) === 0).length;
  if (cleanSheets >= 1) badges.push({ name: "Clean Sheet" });
  if (cleanSheets >= 10) badges.push({ name: "10 clean sheets" });

  for (const c of champions.filter((x) => x.playerId === playerId)) {
    badges.push({ name: "Season Champion", detail: `${c.size === 1 ? "1v1" : "2v2"} · ${monthName(c.season)}` });
  }
  return badges;
}

export { monthName };
