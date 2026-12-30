import { byTime, resultOf, sizeOf, type Replay } from "./rankings";
import { resultFor, streakSet, weekOf, weeklyRun } from "./streaks";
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
  for (const n of [5, 10, 25, 50, 100, 250]) if (mine.length >= n) badges.push({ name: `${n} matches` });

  const sets = [streakSet(matches, playerId, 1, now), streakSet(matches, playerId, 2, now)];
  const bestWin = Math.max(...sets.map((x) => x.bestWin));
  for (const n of [3, 5, 10, 15]) if (bestWin >= n) badges.push({ name: `${n} wins in a row` });
  const bestUnbeaten = Math.max(...sets.map((x) => x.bestUnbeaten));
  if (bestUnbeaten >= 5) badges.push({ name: "5 unbeaten" });
  if (bestUnbeaten >= 10) badges.push({ name: "10 unbeaten" });
  if (bestUnbeaten >= 20) badges.push({ name: "20 unbeaten" });

  // Weekly streak: weeks in a row with at least one match, 1v1 and 2v2 together.
  const bestWeekly = weeklyRun(new Set(mine.map((m) => weekOf(m.playedAt))), now).best;
  for (const n of [4, 8, 12]) if (bestWeekly >= n) badges.push({ name: `${n} weeks in a row` });

  // Bounce Back: a win straight after 3 or more losses in a row (1v1 and 2v2 together).
  let losses = 0;
  let bounced = false;
  for (const m of mine) {
    const r = resultFor(m, playerId);
    if (r === 1 && losses >= 3) bounced = true;
    losses = r === 0 ? losses + 1 : 0;
  }
  if (bounced) badges.push({ name: "Bounce Back" });

  // Big scores: real goals, as shown in match history.
  // Goals in one match, a badge for each step from 3 to 10.
  const mostGoals = Math.max(0, ...mine.map(goalsFor));
  for (const [n, name] of [
    [3, "Hat-trick"],
    [4, "Poker"],
    [5, "Goal Fest"],
    [6, "Double Hat-trick"],
    [7, "Magnificent 7"],
    [8, "Super 8"],
    [9, "Cloud 9"],
    [10, "Perfect 10"],
  ] as const) {
    if (mostGoals >= n) badges.push({ name });
  }
  // Winning margins.
  const biggestWin = Math.max(0, ...mine.filter(won).map((m) => goalsFor(m) - goalsAgainst(m)));
  if (biggestWin >= 4) badges.push({ name: "Thrashing" });
  if (biggestWin >= 6) badges.push({ name: "Demolition" });
  if (biggestWin >= 8) badges.push({ name: "Annihilation" });
  // Both sides together: a goal feast, or nothing at all.
  if (mine.some((m) => m.goalsA + m.goalsB >= 8)) badges.push({ name: "Thriller" });
  if (mine.some((m) => m.goalsA === 0 && m.goalsB === 0 && !m.penaltyWinner)) badges.push({ name: "Bore Draw" });
  // Scoring in 10 matches in a row.
  let scoringRun = 0;
  let bestScoringRun = 0;
  for (const m of mine) {
    scoringRun = goalsFor(m) > 0 ? scoringRun + 1 : 0;
    bestScoringRun = Math.max(bestScoringRun, scoringRun);
  }
  if (bestScoringRun >= 10) badges.push({ name: "Always Scores" });
  const totalGoals = mine.reduce((sum, m) => sum + goalsFor(m), 0);
  for (const n of [50, 100, 200, 500, 1000]) if (totalGoals >= n) badges.push({ name: `${n} goals` });
  if (mine.filter((m) => sizeOf(m) === 2 && won(m)).length >= 10) badges.push({ name: "Dynamic Duo" });
  if (mine.filter((m) => sizeOf(m) === 2).length >= 25) badges.push({ name: "Team Player" });
  if (mine.filter((m) => resultFor(m, playerId) === 0.5).length >= 5) badges.push({ name: "Draw Specialist" });
  const mySide = (m: Match) => (m.sideA.includes(playerId) ? "a" : "b");
  if (mine.filter((m) => m.penaltyWinner && m.penaltyWinner === mySide(m)).length >= 3) badges.push({ name: "Penalty Hero" });

  // 1v1 opponents: the same one 10 times, or 5 different ones.
  const opponents = new Map<string, number>();
  for (const m of mine.filter((x) => sizeOf(x) === 1)) {
    const other = m.sideA.includes(playerId) ? m.sideB[0] : m.sideA[0];
    opponents.set(other, (opponents.get(other) ?? 0) + 1);
  }
  if ([...opponents.values()].some((n) => n >= 10)) badges.push({ name: "Rivals" });
  if (opponents.size >= 5) badges.push({ name: "Social Player" });

  // Loyal Fan: 10 matches with the same club.
  const clubs = new Map<string, number>();
  for (const m of mine) {
    const club = (mySide(m) === "a" ? m.clubA : m.clubB).trim().toLowerCase();
    if (club) clubs.set(club, (clubs.get(club) ?? 0) + 1);
  }
  if ([...clubs.values()].some((n) => n >= 10)) badges.push({ name: "Loyal Fan" });

  // In one session: 5 wins, or 10 matches.
  const nights = new Map<string, Match[]>();
  for (const m of mine) if (m.sessionId) nights.set(m.sessionId, [...(nights.get(m.sessionId) ?? []), m]);
  if ([...nights.values()].some((n) => n.filter(won).length >= 5)) badges.push({ name: "Big Night" });
  if ([...nights.values()].some((n) => n.length >= 10)) badges.push({ name: "Marathon" });
  const nightGoals = Math.max(0, ...[...nights.values()].map((n) => n.reduce((sum, m) => sum + goalsFor(m), 0)));
  if (nightGoals >= 10) badges.push({ name: "Goal Machine" });
  if (nightGoals >= 20) badges.push({ name: "Goal Rush" });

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
  if (cleanSheets >= 25) badges.push({ name: "25 clean sheets" });
  let sheetRun = 0;
  let bestSheetRun = 0;
  for (const m of mine) {
    sheetRun = goalsAgainst(m) === 0 ? sheetRun + 1 : 0;
    bestSheetRun = Math.max(bestSheetRun, sheetRun);
  }
  if (bestSheetRun >= 3) badges.push({ name: "Shutout Streak" });
  if (bestSheetRun >= 5) badges.push({ name: "Fortress" });

  // Wins in total.
  const wins = mine.filter(won);
  for (const n of [25, 50, 100]) if (wins.length >= n) badges.push({ name: `${n} wins` });
  if (wins.filter((m) => sizeOf(m) === 1).length >= 25) badges.push({ name: "Lone Wolf" });
  if (wins.filter((m) => sizeOf(m) === 2).length >= 25) badges.push({ name: "Brothers in Arms" });
  // Close and tidy wins.
  if (wins.filter((m) => goalsFor(m) - goalsAgainst(m) === 1).length >= 5) badges.push({ name: "Nail-biter" });
  if (wins.filter((m) => goalsFor(m) === 1 && goalsAgainst(m) === 0).length >= 5) badges.push({ name: "One-Nil Merchant" });
  if (mine.filter((m) => m.penaltyWinner && m.penaltyWinner === mySide(m)).length >= 5) badges.push({ name: "Shootout King" });

  // Runs: 3 draws in a row; scoring in 20 in a row.
  let drawRun = 0;
  let bestDrawRun = 0;
  for (const m of mine) {
    drawRun = resultFor(m, playerId) === 0.5 ? drawRun + 1 : 0;
    bestDrawRun = Math.max(bestDrawRun, drawRun);
  }
  if (bestDrawRun >= 3) badges.push({ name: "Even Steven" });
  if (bestScoringRun >= 20) badges.push({ name: "Goal Streak" });

  // Sharpshooter: 3 or more goals a match on average, over 10 or more matches.
  if (mine.length >= 10 && totalGoals / mine.length >= 3) badges.push({ name: "Sharpshooter" });

  // Nights: 20 matches, or 10 wins, in one session; and 10 different sessions played in.
  if ([...nights.values()].some((n) => n.length >= 20)) badges.push({ name: "Iron Man" });
  if ([...nights.values()].some((n) => n.filter(won).length >= 10)) badges.push({ name: "Unstoppable Night" });
  if (nights.size >= 10) badges.push({ name: "Season Ticket" });

  // 1v1 rivals: the same one 25 times, 10 different ones, and beating the one who beat you last time.
  if ([...opponents.values()].some((n) => n >= 25)) badges.push({ name: "Arch Rivals" });
  if (opponents.size >= 10) badges.push({ name: "Social Butterfly" });
  const lastAgainst = new Map<string, number>();
  let revenge = false;
  for (const m of mine.filter((x) => sizeOf(x) === 1)) {
    const other = m.sideA.includes(playerId) ? m.sideB[0] : m.sideA[0];
    const r = resultFor(m, playerId)!;
    if (r === 1 && lastAgainst.get(other) === 0) revenge = true;
    lastAgainst.set(other, r);
  }
  if (revenge) badges.push({ name: "Revenge" });

  // Club Hopper: 10 different clubs.
  if (clubs.size >= 10) badges.push({ name: "Club Hopper" });

  // ---------- The road to 100 ----------
  const draws = mine.filter((m) => resultFor(m, playerId) === 0.5);
  if (totalGoals > 0) badges.push({ name: "First Goal" });
  if (draws.length > 0) badges.push({ name: "First Draw" });
  if (mine.length >= 500) badges.push({ name: "500 matches" });
  if (wins.length >= 250) badges.push({ name: "250 wins" });
  if (bestWin >= 20) badges.push({ name: "20 wins in a row" });
  if (bestUnbeaten >= 30) badges.push({ name: "30 unbeaten" });
  if (bestWeekly >= 52) badges.push({ name: "52 weeks in a row" });
  if (cleanSheets >= 50) badges.push({ name: "50 clean sheets" });
  if (bestSheetRun >= 10) badges.push({ name: "Iron Curtain" });
  // Untouchable: 5 wins in a row, none of them conceding.
  let shutoutWins = 0;
  let bestShutoutWins = 0;
  for (const m of mine) {
    shutoutWins = won(m) && goalsAgainst(m) === 0 ? shutoutWins + 1 : 0;
    bestShutoutWins = Math.max(bestShutoutWins, shutoutWins);
  }
  if (bestShutoutWins >= 5) badges.push({ name: "Untouchable" });
  if (mine.filter((m) => goalsFor(m) >= 3).length >= 5) badges.push({ name: "Hat-trick Hero" });
  if (draws.some((m) => m.goalsA >= 3 && m.goalsB >= 3)) badges.push({ name: "Shared Spoils" });
  if (mine.some((m) => m.goalsA + m.goalsB >= 12)) badges.push({ name: "Goal Avalanche" });
  if (biggestWin >= 10) badges.push({ name: "Total Domination" });
  const shootoutWins = mine.filter((m) => m.penaltyWinner && m.penaltyWinner === mySide(m)).length;
  if (shootoutWins >= 1) badges.push({ name: "Cool Under Pressure" });
  if (shootoutWins >= 10) badges.push({ name: "Shootout Legend" });
  if (wins.filter((m) => sizeOf(m) === 2).length >= 50) badges.push({ name: "Dream Team" });
  // 2v2 teammates: 5 different ones, or 25 matches with the same one.
  const teammates = new Map<string, number>();
  for (const m of mine.filter((x) => sizeOf(x) === 2)) {
    for (const id of m.sideA.includes(playerId) ? m.sideA : m.sideB) if (id !== playerId) teammates.set(id, (teammates.get(id) ?? 0) + 1);
  }
  if (teammates.size >= 5) badges.push({ name: "Team Builder" });
  if ([...teammates.values()].some((n) => n >= 25)) badges.push({ name: "Ride or Die" });
  // Nemesis: 10 wins against the same 1v1 opponent.
  const beaten = new Map<string, number>();
  for (const m of wins.filter((x) => sizeOf(x) === 1)) {
    const other = m.sideA.includes(playerId) ? m.sideB[0] : m.sideA[0];
    beaten.set(other, (beaten.get(other) ?? 0) + 1);
  }
  if ([...beaten.values()].some((n) => n >= 10)) badges.push({ name: "Nemesis" });
  if (nights.size >= 25) badges.push({ name: "Regular" });
  if (nights.size >= 50) badges.push({ name: "Veteran" });
  if (nightGoals >= 30) badges.push({ name: "Goal Flood" });
  if (clubs.size >= 25) badges.push({ name: "Club Collector" });
  if ([...clubs.values()].some((n) => n >= 50)) badges.push({ name: "One-Club Legend" });
  if (champions.filter((x) => x.playerId === playerId).length >= 3) badges.push({ name: "Dynasty" });

  for (const c of champions.filter((x) => x.playerId === playerId)) {
    badges.push({ name: "Season Champion", detail: `${c.size === 1 ? "1v1" : "2v2"} · ${monthName(c.season)}` });
  }
  return badges;
}

export { monthName };
