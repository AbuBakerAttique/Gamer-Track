// A group's year in review: totals, awards, the best rivalry and each player's year, worked out
// from the same matches the tables count (disputed ones are left out, see countable). Read only.
import type { CardResult, Game } from "./card-games";
import { countable } from "./confirm";
import { byTime, resultOf, sizeOf } from "./rankings";
import type { GroupData, Match, Player } from "./types";

/** Fewest matches for the best win rate, so two lucky games don't take it. */
export const MIN_FOR_WIN_RATE = 10;

export type Award = {
  id: string;
  title: string;
  /** Who won it; more than one on a tie. */
  playerIds: string[];
  /** The headline number, e.g. "42 goals". */
  value: string;
  /** A line of detail, e.g. "in 30 matches". */
  detail?: string;
};

export type MatchMoment = { match: Match; title: string };

export type Rivalry = {
  a: string;
  b: string;
  played: number;
  winsA: number;
  winsB: number;
  draws: number;
  goalsA: number;
  goalsB: number;
};

export type PlayerYear = {
  playerId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  nights: number;
  cardWins: number;
  /** Their biggest win of the year. */
  bestWin: Match | null;
  /** Who they played most (1v1), and the record against them. */
  mostPlayed: { opponent: string; played: number; won: number; lost: number } | null;
};

export type YearInReview = {
  year: number;
  matches: number;
  goals: number;
  nights: number;
  cardGames: number;
  chainGames: number;
  /** Matches in each month, January first. */
  byMonth: number[];
  /** The night with the most matches. */
  busiestNight: { date: string; matches: number } | null;
  awards: Award[];
  moments: MatchMoment[];
  rivalry: Rivalry | null;
  cardChampions: { game: Game; playerIds: string[]; wins: number; played: number }[];
  players: PlayerYear[];
};

const inYear = (iso: string, year: number) => new Date(iso).getUTCFullYear() === year;

/** Everyone with the highest value, if that value is above zero. */
function leaders(values: Map<string, number>): { ids: string[]; best: number } {
  let best = 0;
  let ids: string[] = [];
  for (const [id, v] of values) {
    if (v > best) [best, ids] = [v, [id]];
    else if (v === best && v > 0) ids.push(id);
  }
  return { ids, best };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const margin = (m: Match) => Math.abs(m.goalsA - m.goalsB);
const total = (m: Match) => m.goalsA + m.goalsB;

/** The year a review is for: last year in January (the year just ended), otherwise this year. */
export const reviewYear = (now: string) => {
  const d = new Date(now);
  return d.getUTCMonth() === 0 ? d.getUTCFullYear() - 1 : d.getUTCFullYear();
};

/** Whether to offer the review: from December to the end of January, once the year had a match. */
export function offerReview(data: GroupData, now: string): number | null {
  const month = new Date(now).getUTCMonth();
  if (month !== 11 && month !== 0) return null;
  const year = reviewYear(now);
  return countable(data).matches.some((m) => inYear(m.playedAt, year)) ? year : null;
}

export function yearInReview(source: GroupData, year: number): YearInReview {
  const data = countable(source);
  const matches = data.matches.filter((m) => inYear(m.playedAt, year)).sort(byTime);
  const sessions = data.sessions.filter((s) => inYear(s.startedAt, year));
  const cards = data.cardResults.filter((r) => inYear(r.playedAt, year));
  const chains = (data.chainResults ?? []).filter((r) => inYear(r.finishedAt, year));

  const people = new Map<string, PlayerYear>();
  const person = (id: string) => {
    if (!people.has(id)) {
      people.set(id, { playerId: id, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, nights: 0, cardWins: 0, bestWin: null, mostPlayed: null });
    }
    return people.get(id)!;
  };

  // Football: every match, each player on each side.
  const streak = new Map<string, number>();
  const bestStreak = new Map<string, number>();
  for (const m of matches) {
    const score = resultOf(m);
    const sides: [string[], number, number, number][] = [
      [m.sideA, score, m.goalsA, m.goalsB],
      [m.sideB, 1 - score, m.goalsB, m.goalsA],
    ];
    for (const [ids, result, gf, ga] of sides) {
      for (const id of ids) {
        const p = person(id);
        p.played++;
        p.goalsFor += gf;
        p.goalsAgainst += ga;
        if (result === 1) {
          p.won++;
          if (!p.bestWin || margin(m) > margin(p.bestWin) || (margin(m) === margin(p.bestWin) && total(m) > total(p.bestWin))) p.bestWin = m;
          streak.set(id, (streak.get(id) ?? 0) + 1);
          bestStreak.set(id, Math.max(bestStreak.get(id) ?? 0, streak.get(id)!));
        } else {
          if (result === 0) p.lost++;
          else p.drawn++;
          streak.set(id, 0);
        }
      }
    }
  }

  // 1v1 meetings, for the rivalry and each player's most played opponent.
  const pairs = new Map<string, Rivalry>();
  for (const m of matches.filter((x) => sizeOf(x) === 1)) {
    const [x, y] = [m.sideA[0], m.sideB[0]];
    const [a, b] = x < y ? [x, y] : [y, x];
    const key = `${a}:${b}`;
    if (!pairs.has(key)) pairs.set(key, { a, b, played: 0, winsA: 0, winsB: 0, draws: 0, goalsA: 0, goalsB: 0 });
    const r = pairs.get(key)!;
    const [ga, gb] = a === x ? [m.goalsA, m.goalsB] : [m.goalsB, m.goalsA];
    r.played++;
    r.goalsA += ga;
    r.goalsB += gb;
    if (ga > gb) r.winsA++;
    else if (gb > ga) r.winsB++;
    else r.draws++;
  }
  const allPairs = [...pairs.values()];
  // The best rivalry: most meetings, then the closest record.
  const rivalry =
    allPairs.sort((p, q) => q.played - p.played || Math.abs(p.winsA - p.winsB) - Math.abs(q.winsA - q.winsB))[0] ?? null;
  for (const p of people.values()) {
    const mine = allPairs.filter((r) => r.a === p.playerId || r.b === p.playerId).sort((r, s) => s.played - r.played)[0];
    if (mine) {
      const isA = mine.a === p.playerId;
      p.mostPlayed = { opponent: isA ? mine.b : mine.a, played: mine.played, won: isA ? mine.winsA : mine.winsB, lost: isA ? mine.winsB : mine.winsA };
    }
  }

  // Game nights: who was there.
  for (const s of sessions) for (const id of s.present) person(id).nights++;

  // Card games: first place (or the winning pair) wins.
  const winnersOf = (game: Game | undefined, r: CardResult) => (game?.format === "teams" ? r.placings.slice(0, 2) : r.placings.slice(0, 1));
  const gameById = new Map(data.games.map((g) => [g.id, g]));
  for (const r of cards) for (const id of winnersOf(gameById.get(r.gameId), r)) person(id).cardWins++;
  const cardChampions = data.games
    .map((game) => {
      const results = cards.filter((r) => r.gameId === game.id);
      const wins = new Map<string, number>();
      for (const r of results) for (const id of winnersOf(game, r)) wins.set(id, (wins.get(id) ?? 0) + 1);
      const { ids, best } = leaders(wins);
      return { game, playerIds: ids, wins: best, played: results.length };
    })
    .filter((c) => c.played > 0 && c.playerIds.length > 0)
    .sort((x, y) => y.played - x.played);

  const of = (pick: (p: PlayerYear) => number) => new Map([...people.values()].map((p) => [p.playerId, pick(p)]));
  const awards: Award[] = [];
  const add = (id: string, title: string, values: Map<string, number>, value: (n: number) => string, detail?: (ids: string[]) => string | undefined) => {
    const { ids, best } = leaders(values);
    if (ids.length) awards.push({ id, title, playerIds: ids, value: value(best), detail: detail?.(ids) });
  };
  const playedIn = (ids: string[]) => (ids.length === 1 ? `in ${plural(people.get(ids[0])!.played, "match", "matches")}` : undefined);
  add("scorer", "Top scorer", of((p) => p.goalsFor), (n) => plural(n, "goal"), playedIn);
  add("wins", "Most wins", of((p) => p.won), (n) => plural(n, "win"), playedIn);
  // Win rate in tenths of a percent, so leaders() compares whole numbers.
  add(
    "rate",
    "Best win rate",
    of((p) => (p.played >= MIN_FOR_WIN_RATE ? Math.round((p.won / p.played) * 1000) : 0)),
    (n) => `${Math.round(n / 10)}%`,
    () => `at least ${MIN_FOR_WIN_RATE} matches`,
  );
  add("streak", "Longest winning run", bestStreak, (n) => `${n} in a row`);
  add("regular", "Most game nights", of((p) => p.nights), (n) => plural(n, "night"));
  add("busy", "Most matches", of((p) => p.played), (n) => plural(n, "match", "matches"));
  add("cards", "Card sharp", of((p) => p.cardWins), (n) => plural(n, "card game win"));

  // Chain Five: seats are accounts, so they're matched to the group's players.
  const playerOfUser = new Map(data.players.filter((p: Player) => p.userId).map((p) => [p.userId!, p.id]));
  const chainWins = new Map<string, number>();
  for (const r of chains) {
    r.seats.forEach((uid, seat) => {
      const pid = playerOfUser.get(uid);
      if (pid && seat % r.teams === r.winner) chainWins.set(pid, (chainWins.get(pid) ?? 0) + 1);
    });
  }
  add("chain", "Chain Five champion", chainWins, (n) => plural(n, "win"));

  const moments: MatchMoment[] = [];
  const biggest = [...matches].sort((x, y) => margin(y) - margin(x) || total(y) - total(x))[0];
  if (biggest && margin(biggest) > 0) moments.push({ match: biggest, title: "Biggest win" });
  const wildest = [...matches].sort((x, y) => total(y) - total(x) || margin(x) - margin(y))[0];
  if (wildest && wildest !== biggest && total(wildest) > 0) moments.push({ match: wildest, title: "Most goals in a match" });

  const perNight = new Map<string, number>();
  for (const m of matches) if (m.sessionId) perNight.set(m.sessionId, (perNight.get(m.sessionId) ?? 0) + 1);
  const [busiestId, busiestCount] = [...perNight].sort((x, y) => y[1] - x[1])[0] ?? [];
  const busiestSession = sessions.find((s) => s.id === busiestId) ?? data.sessions.find((s) => s.id === busiestId);

  const byMonth = Array.from({ length: 12 }, () => 0);
  for (const m of matches) byMonth[new Date(m.playedAt).getUTCMonth()]++;

  return {
    year,
    matches: matches.length,
    goals: matches.reduce((sum, m) => sum + total(m), 0),
    nights: sessions.length,
    cardGames: cards.length,
    chainGames: chains.length,
    byMonth,
    busiestNight: busiestSession && busiestCount ? { date: busiestSession.startedAt, matches: busiestCount } : null,
    awards,
    moments,
    rivalry: rivalry && rivalry.played >= 2 ? rivalry : null,
    cardChampions,
    players: [...people.values()].filter((p) => p.played + p.nights + p.cardWins > 0).sort((x, y) => y.played - x.played || y.nights - x.nights),
  };
}
