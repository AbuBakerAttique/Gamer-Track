// Card games (owner's answers, 23 December 2026): a group's own games, results as a finishing
// order, and one rating table per game. Worked out from history, like football, so editing
// or deleting a result recalculates everything.
//
//   ffa (everyone for themselves): placings run from first to last. Each player is compared
//     with every other player in the game: finishing ahead is a win against them. The K factor
//     is shared out over the opponents, so a big game moves a rating about as much as a 1v1.
//   teams (2 vs 2): placings are the winning pair, then the losing pair. Rated like football
//     2v2 (average of the pair), without a goal margin.
import { RANKED_AFTER, START, seasonOf } from "./rankings";

export type GameFormat = "ffa" | "teams";

export type Game = {
  id: string;
  groupId: string;
  name: string;
  format: GameFormat;
  /** A removed game keeps its results and table, but cannot be picked for a new result. */
  archivedAt: string | null;
  createdAt: string;
};

export type CardResult = {
  id: string;
  groupId: string;
  gameId: string;
  sessionId: string | null;
  /** ffa: first place to last. teams: winning pair, then losing pair. */
  placings: string[];
  playedAt: string;
  createdBy: string | null;
  updatedAt: string;
};

export type CardRow = {
  playerId: string;
  rating: number;
  played: number;
  /** ffa: games finished first. teams: games won. */
  wins: number;
  /** Sum of finishing places (ffa), for the average. Teams count 1 for a win, 2 for a loss. */
  placeTotal: number;
};

export type CardTable = { ranked: CardRow[]; unranked: CardRow[] };

const K = 32;

export const FORMAT_LABEL: Record<GameFormat, string> = { ffa: "Everyone for themselves", teams: "2 vs 2" };

const byTime = (x: CardResult, y: CardResult) => x.playedAt.localeCompare(y.playedAt) || x.id.localeCompare(y.id);

/** The place each player finished in. Teams: the winning pair is 1st, the losing pair 2nd. */
export function placesOf(format: GameFormat, placings: string[]): Map<string, number> {
  return new Map(placings.map((id, i) => [id, format === "teams" ? (i < 2 ? 1 : 2) : i + 1]));
}

/** Winners first, as the result is shown: "Ali & Bilal beat Hamza & Saad", or "1. Ali 2. Hamza 3. Saad". */
export function describeResult(format: GameFormat, placings: string[], name: (id: string) => string): string {
  if (format === "teams") return `${placings.slice(0, 2).map(name).join(" & ")} beat ${placings.slice(2).map(name).join(" & ")}`;
  return placings.map((id, i) => `${i + 1}. ${name(id)}`).join("  ");
}

const expected = (mine: number, theirs: number) => 1 / (1 + 10 ** ((theirs - mine) / 400));

export type CardReplay = {
  rows: Map<string, CardRow>;
  /** Result id -> player id -> rating change. */
  changes: Map<string, Map<string, number>>;
};

/** Replays one game's results in time order. Results of other games are ignored. */
export function cardReplay(game: Pick<Game, "id" | "format">, results: CardResult[], playerIds: string[] = []): CardReplay {
  const rows = new Map<string, CardRow>();
  const row = (id: string) => {
    if (!rows.has(id)) rows.set(id, { playerId: id, rating: START, played: 0, wins: 0, placeTotal: 0 });
    return rows.get(id)!;
  };
  playerIds.forEach(row);
  const changes = new Map<string, Map<string, number>>();

  for (const r of [...results].filter((x) => x.gameId === game.id).sort(byTime)) {
    const players = r.placings.map(row);
    const before = new Map(players.map((p) => [p.playerId, p.rating]));
    const delta = new Map(players.map((p) => [p.playerId, 0]));

    if (game.format === "teams") {
      if (players.length !== 4) continue;
      const avg = (pair: CardRow[]) => (before.get(pair[0].playerId)! + before.get(pair[1].playerId)!) / 2;
      const change = K * (1 - expected(avg(players.slice(0, 2)), avg(players.slice(2))));
      players.forEach((p, i) => delta.set(p.playerId, i < 2 ? change : -change));
    } else {
      const k = K / Math.max(1, players.length - 1);
      for (let i = 0; i < players.length; i++) {
        for (let j = i + 1; j < players.length; j++) {
          // i finished ahead of j.
          const a = players[i].playerId;
          const b = players[j].playerId;
          const change = k * (1 - expected(before.get(a)!, before.get(b)!));
          delta.set(a, delta.get(a)! + change);
          delta.set(b, delta.get(b)! - change);
        }
      }
    }

    const places = placesOf(game.format, r.placings);
    for (const p of players) {
      p.rating += delta.get(p.playerId)!;
      p.played += 1;
      const place = places.get(p.playerId)!;
      if (place === 1) p.wins += 1;
      p.placeTotal += place;
    }
    changes.set(r.id, delta);
  }
  return { rows, changes };
}

/** Rating table for one game: ranked after 3 games, by rating; the rest by games played. */
export function cardTable(game: Pick<Game, "id" | "format">, results: CardResult[], listed: string[], season: string | null = null): CardTable {
  const inSeason = season ? results.filter((r) => seasonOf(r.playedAt) === season) : results;
  const all = [...cardReplay(game, inSeason, listed).rows.values()].filter((r) => listed.includes(r.playerId));
  return {
    ranked: all.filter((r) => r.played >= RANKED_AFTER).sort((x, y) => y.rating - x.rating || y.wins - x.wins),
    unranked: all.filter((r) => r.played < RANKED_AFTER).sort((x, y) => y.played - x.played || y.rating - x.rating),
  };
}

/** One player's record in each game they have played, all time. */
export function cardRecords(games: Game[], results: CardResult[], playerId: string): { game: Game; row: CardRow; rank: number | null }[] {
  return games.flatMap((game) => {
    const replayed = cardReplay(game, results);
    const row = replayed.rows.get(playerId);
    if (!row || row.played === 0) return [];
    const ranked = [...replayed.rows.values()].filter((r) => r.played >= RANKED_AFTER).sort((x, y) => y.rating - x.rating || y.wins - x.wins);
    const i = ranked.findIndex((r) => r.playerId === playerId);
    return [{ game, row, rank: i < 0 ? null : i + 1 }];
  });
}

/** Games that can be picked for a new result, and games that still have a table to show. */
export const activeGames = (games: Game[]) => games.filter((g) => !g.archivedAt);
export const gamesWithTables = (games: Game[], results: CardResult[]) =>
  games.filter((g) => !g.archivedAt || results.some((r) => r.gameId === g.id));
