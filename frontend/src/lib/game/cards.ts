// Result cards, session recaps, season cards and the public page (PLAN.md "Sharing").
// Everything is worked out from match history, like the tables. A card is saved when a
// member shares it, so the link and its image show exactly what the member saw.
import { earnedBadges } from "./badges";
import { countable } from "./confirm";
import { START, adjusted, byTime, replay, seasonOf, sizeOf, toTable } from "./rankings";
import { resultFor, streakSet } from "./streaks";
import type { EarnedBadge, GroupData, Match, Player, Side, Size, Title } from "./types";
import { Stats } from "./views";
import { yearInReview } from "./year";
import { monthName, shortDate } from "../format";

type SizeLabel = "1v1" | "2v2";
const label = (size: Size): SizeLabel => (size === 1 ? "1v1" : "2v2");

// ---------------------------------------------------------------------------
// Card shapes (stored as JSON in `shares.card`, drawn by the image route)
// ---------------------------------------------------------------------------

export type CardPlayer = {
  name: string;
  /** Season rating after the match. */
  rating: number;
  /** A streak of 3 or more after the match, such as "4 wins in a row". */
  streak?: string;
};

export type ResultCard = {
  kind: "result";
  size: SizeLabel;
  playedAt: string;
  halfLength: number;
  goalsA: number;
  goalsB: number;
  clubA: string;
  clubB: string;
  penaltyWinner: Side | null;
  sideA: CardPlayer[];
  sideB: CardPlayer[];
  /** Rating change of each player on side A. */
  change: number;
  /** Rating change of each player on side B. */
  changeB: number;
  /** Streak enders, new badges and titles changing hands. */
  callouts: string[];
};

export type RecapMove = { name: string; rank: number | null; was: number | null; rating: number; change: number };

export type RecapCard = {
  kind: "recap";
  startedAt: string;
  matches: number;
  results: { a: string; b: string; goalsA: number; goalsB: number }[];
  movement: { size: SizeLabel; rows: RecapMove[] }[];
  /** Streaks at the end of the night, streak enders, new badges and titles changing hands. */
  callouts: string[];
};

export type SeasonBlock = {
  size: SizeLabel;
  rating: number;
  /** 1-based rank in the final table, null with fewer than 3 matches. */
  rank: number | null;
  ranked: number;
  champion: boolean;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  /** The win against the highest-rated opponent, ties to the bigger margin. */
  bestWin: { opponents: string; score: string; opponentRating: number } | null;
  /** The opponent played most, ties to the closest head-to-head. Record is from the player's side. */
  rival: { name: string; played: number; won: number; drawn: number; lost: number } | null;
};

export type SeasonCard = { kind: "season"; season: string; name: string; tables: SeasonBlock[] };

/** Global player card (story-sized), PLAN.md "Share cards". */
export type PlayerCard = {
  kind: "player";
  username: string;
  country: string;
  rating: number;
  provisional: boolean;
  played: number;
  won: number;
  drawn: number;
  lost: number;
};

/** Global rank card (story-sized): where the player stands, worldwide or in their country. */
export type RankCard = { kind: "rank"; username: string; rank: number; of: number; scope: string; rating: number };

/**
 * A group's year in review, for the group chat. Saved as a season share with the month "00"
 * (ref "YYYY-00:<sharer's player id>"), so the database's existing season rules take it.
 */
export type YearCard = {
  kind: "year";
  year: number;
  matches: number;
  goals: number;
  nights: number;
  cardGames: number;
  players: number;
  /** The first few awards, in the review's order. */
  awards: { id: string; title: string; names: string; value: string }[];
  /** Rivalry of the year, 1v1, with at least 2 meetings. */
  rivalry: { a: string; b: string; played: number; winsA: number; winsB: number; draws: number } | null;
};

export type Card = ResultCard | RecapCard | SeasonCard | PlayerCard | RankCard | YearCard;

/** What share_card returns to anyone with the link. */
export type SharedCard = { kind: Card["kind"]; groupId: string | null; groupName: string; publicPage: boolean; card: Card; updatedAt: string };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const names = (data: GroupData) => {
  const map = new Map(data.players.map((p) => [p.id, p.name]));
  return (id: string) => map.get(id) ?? "Someone";
};
const join = (list: string[]) => (list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} & ${list[list.length - 1]}`);
const upTo = (matches: Match[], m: Match) => matches.filter((x) => byTime(x, m) <= 0);
const before = (matches: Match[], m: Match) => matches.filter((x) => byTime(x, m) < 0);
const withMatches = (data: GroupData, matches: Match[]): GroupData => ({ ...data, matches });

function streakText(matches: Match[], playerId: string, size: Size, now: string): string | undefined {
  const s = streakSet(matches, playerId, size, now);
  if (s.win >= 3) return `${s.win} wins in a row`;
  if (s.unbeaten >= 3) return `${s.unbeaten} unbeaten`;
  return undefined;
}

/** "Ali ended Hamza's 6-match win streak", for streaks of 5 or more ended by this match. */
function streakEnders(prior: Match[], m: Match, name: (id: string) => string): string[] {
  const size = sizeOf(m);
  const out: string[] = [];
  for (const [side, other] of [
    [m.sideA, m.sideB],
    [m.sideB, m.sideA],
  ] as const) {
    for (const id of side) {
      const run = streakSet(prior, id, size, m.playedAt).win;
      if (run >= 5 && resultFor(m, id) !== 1) out.push(`${join(other.map(name))} ended ${name(id)}'s ${run}-match win streak`);
    }
  }
  return out;
}

const badgeKey = (b: EarnedBadge) => `${b.name}|${b.detail ?? ""}`;

/** Badges the players earned between two points in history. */
function newBadges(data: GroupData, playerIds: string[], prior: Match[], after: Match[], now: string, name: (id: string) => string): string[] {
  const champions = new Stats(data, now).champions();
  const out: string[] = [];
  for (const id of playerIds) {
    const had = new Set(earnedBadges(id, prior, data.sessions, champions, now).map(badgeKey));
    for (const b of earnedBadges(id, after, data.sessions, champions, now)) {
      if (!had.has(badgeKey(b))) out.push(`${name(id)} earned ${b.name}${b.detail ? ` (${b.detail})` : ""}`);
    }
  }
  return out;
}

/** Titles that changed hands between two points in history, in the given sizes. */
function titleChanges(data: GroupData, prior: Match[], after: Match[], now: string, sizes: Size[], name: (id: string) => string): string[] {
  const key = (t: Title) => `${t.name}|${t.size}`;
  const was = new Map(new Stats(withMatches(data, prior), now).titles().map((t) => [key(t), t]));
  const out: string[] = [];
  for (const t of new Stats(withMatches(data, after), now).titles()) {
    if (!sizes.includes(t.size)) continue;
    const old = was.get(key(t));
    if (old && [...old.holders].sort().join() === [...t.holders].sort().join()) continue;
    const who = join(t.holders.map(name));
    out.push(`${who} ${t.holders.length > 1 ? "take" : "takes"} ${t.name} (${label(t.size)})`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Result card
// ---------------------------------------------------------------------------

export function resultCard(all: GroupData, matchId: string): ResultCard | null {
  const data = countable(all);
  // A disputed result has no card until it is settled.
  const m = data.matches.find((x) => x.id === matchId);
  if (!m) return null;
  const name = names(data);
  const size = sizeOf(m);
  const season = seasonOf(m.playedAt);
  const after = upTo(data.matches, m);
  const prior = before(data.matches, m);
  const r = replay(
    data.players.map((p) => p.id),
    after.filter((x) => seasonOf(x.playedAt) === season),
    size,
  );
  const player = (id: string): CardPlayer => {
    const streak = streakText(after, id, size, m.playedAt);
    return { name: name(id), rating: Math.round(r.rows.get(id)?.rating ?? START), ...(streak ? { streak } : {}) };
  };
  const everyone = [...m.sideA, ...m.sideB];
  return {
    kind: "result",
    size: label(size),
    playedAt: m.playedAt,
    halfLength: m.halfLength,
    goalsA: m.goalsA,
    goalsB: m.goalsB,
    clubA: m.clubA,
    clubB: m.clubB,
    penaltyWinner: m.penaltyWinner,
    sideA: m.sideA.map(player),
    sideB: m.sideB.map(player),
    change: Math.round(r.changes.get(m.id) ?? 0),
    changeB: Math.round(r.changesB.get(m.id) ?? 0),
    callouts: [
      ...streakEnders(prior, m, name),
      ...newBadges(data, everyone, prior, after, m.playedAt, name),
      ...titleChanges(data, prior, after, m.playedAt, [size], name),
    ].slice(0, 6),
  };
}

// ---------------------------------------------------------------------------
// Session recap
// ---------------------------------------------------------------------------

export function recapCard(all: GroupData, sessionId: string): RecapCard | null {
  const data = countable(all);
  const session = data.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const name = names(data);
  const night = data.matches.filter((m) => m.sessionId === sessionId).sort(byTime);
  const card: RecapCard = { kind: "recap", startedAt: session.startedAt, matches: night.length, results: [], movement: [], callouts: [] };
  if (!night.length) return card;

  const first = night[0];
  const last = night[night.length - 1];
  const prior = before(data.matches, first);
  const after = upTo(data.matches, last);
  const now = last.playedAt;
  const season = seasonOf(now);
  const sizes = ([1, 2] as const).filter((size) => night.some((m) => sizeOf(m) === size));
  const playedTonight = (size: Size) => [...new Set(night.filter((m) => sizeOf(m) === size).flatMap((m) => [...m.sideA, ...m.sideB]))];

  card.results = night.map((m) => ({ a: join(m.sideA.map(name)), b: join(m.sideB.map(name)), goalsA: m.goalsA, goalsB: m.goalsB }));

  const statsBefore = new Stats(withMatches(data, prior), now);
  const statsAfter = new Stats(withMatches(data, after), now);
  // Removed players keep their results but are not in the tables; the card follows the tables.
  for (const size of sizes) {
    const ranked = (s: Stats) => s.tables(season)[label(size)].ranked.map((r) => r.playerId);
    const rankedBefore = ranked(statsBefore);
    const rankedAfter = ranked(statsAfter);
    const rows = playedTonight(size)
      .filter((id) => statsAfter.listed.has(id))
      .map((id): RecapMove => {
        const ratingAfter = statsAfter.replay(season, size).rows.get(id)?.rating ?? START;
        const ratingBefore = statsBefore.replay(season, size).rows.get(id)?.rating ?? START;
        const rank = rankedAfter.indexOf(id);
        const was = rankedBefore.indexOf(id);
        return { name: name(id), rank: rank >= 0 ? rank + 1 : null, was: was >= 0 ? was + 1 : null, rating: Math.round(ratingAfter), change: Math.round(ratingAfter - ratingBefore) };
      })
      .sort((x, y) => (x.rank ?? 999) - (y.rank ?? 999) || y.rating - x.rating);
    card.movement.push({ size: label(size), rows });
  }

  const callouts: string[] = [];
  for (const size of sizes) {
    for (const id of playedTonight(size)) {
      const streak = streakText(after, id, size, now);
      if (streak) callouts.push(`${name(id)}: ${streak}${sizes.length > 1 ? ` (${label(size)})` : ""}`);
    }
  }
  for (const m of night) callouts.push(...streakEnders(before(data.matches, m), m, name));
  const everyone = [...new Set(night.flatMap((m) => [...m.sideA, ...m.sideB]))];
  callouts.push(...newBadges(data, everyone, prior, after, now, name));
  callouts.push(...titleChanges(data, prior, after, now, [...sizes], name));
  card.callouts = callouts.slice(0, 8);
  return card;
}

// ---------------------------------------------------------------------------
// Season card (end of the month)
// ---------------------------------------------------------------------------

export function seasonCard(all: GroupData, season: string, playerId: string): SeasonCard | null {
  const data = countable(all);
  const player = data.players.find((p) => p.id === playerId);
  if (!player) return null;
  const name = names(data);
  const everyone = new Set(data.players.map((p) => p.id));
  const seasonMatches = data.matches.filter((m) => seasonOf(m.playedAt) === season).sort(byTime);
  const tables: SeasonBlock[] = [];

  for (const size of [1, 2] as const) {
    const r = replay([...everyone], seasonMatches, size);
    const row = r.rows.get(playerId);
    if (!row || row.played === 0) continue;
    // Champions are kept even for players removed since, as on the Table tab.
    const ranked = toTable(r.rows.values(), everyone).ranked;
    const index = ranked.findIndex((x) => x.playerId === playerId);
    const mine = seasonMatches.filter((m) => sizeOf(m) === size && resultFor(m, playerId) !== null);

    let bestWin: SeasonBlock["bestWin"] = null;
    let bestKey: [number, number] | null = null;
    for (const m of mine) {
      if (resultFor(m, playerId) !== 1) continue;
      const onA = m.sideA.includes(playerId);
      const [ratingA, ratingB] = r.before.get(m.id) ?? [START, START];
      const opponentRating = onA ? ratingB : ratingA;
      const margin = Math.abs(adjusted(m.goalsA, m.halfLength) - adjusted(m.goalsB, m.halfLength));
      if (!bestKey || opponentRating > bestKey[0] || (opponentRating === bestKey[0] && margin > bestKey[1])) {
        bestKey = [opponentRating, margin];
        bestWin = {
          opponents: join((onA ? m.sideB : m.sideA).map(name)),
          score: onA ? `${m.goalsA}-${m.goalsB}` : `${m.goalsB}-${m.goalsA}`,
          opponentRating: Math.round(opponentRating),
        };
      }
    }

    // In 2v2 each player on the other side counts as an opponent.
    const versus = new Map<string, { played: number; won: number; drawn: number; lost: number }>();
    for (const m of mine) {
      const opponents = m.sideA.includes(playerId) ? m.sideB : m.sideA;
      const result = resultFor(m, playerId);
      for (const id of opponents) {
        const v = versus.get(id) ?? { played: 0, won: 0, drawn: 0, lost: 0 };
        v.played += 1;
        if (result === 1) v.won += 1;
        else if (result === 0) v.lost += 1;
        else v.drawn += 1;
        versus.set(id, v);
      }
    }
    const rival = [...versus.entries()].sort(
      ([xid, x], [yid, y]) => y.played - x.played || Math.abs(x.won - x.lost) - Math.abs(y.won - y.lost) || xid.localeCompare(yid),
    )[0];

    tables.push({
      size: label(size),
      rating: Math.round(row.rating),
      rank: index >= 0 ? index + 1 : null,
      ranked: ranked.length,
      champion: index === 0,
      played: row.played,
      won: row.won,
      drawn: row.drawn,
      lost: row.lost,
      bestWin,
      rival: rival ? { name: name(rival[0]), ...rival[1] } : null,
    });
  }
  return tables.length ? { kind: "season", season, name: player.name, tables } : null;
}

/** Finished seasons a player has a card for, newest first. */
export function seasonsPlayed(data: GroupData, playerId: string, now: string): string[] {
  const current = seasonOf(now);
  const seasons = new Set(data.matches.filter((m) => resultFor(m, playerId) !== null).map((m) => seasonOf(m.playedAt)));
  return [...seasons].filter((s) => s < current).sort().reverse();
}

// ---------------------------------------------------------------------------
// Public page
// ---------------------------------------------------------------------------

/** What public_groups() returns for the home page. */
export type PublicGroupSummary = { id: string; name: string; members: number; matches: number };

/** What public_group() returns: usernames and results only, guests numbered. */
export type PublicGroupData = {
  id: string;
  name: string;
  players: { id: string; username: string | null; guest: number | null; removed: boolean }[];
  matches: {
    id: string;
    sideA: string[];
    sideB: string[];
    goalsA: number;
    goalsB: number;
    halfLength: number;
    penaltyWinner: Side | null;
    playedAt: string;
  }[];
};

/** How a visitor sees a player: @username, "Guest 2", or "Former player". */
export const publicName = (p: PublicGroupData["players"][number]) =>
  p.username ? `@${p.username}` : p.guest ? `Guest ${p.guest}` : "Former player";

/** Turns the public read into GroupData, so the same table code works for visitors. */
export function publicGroupData(pub: PublicGroupData): GroupData {
  const players: Player[] = pub.players.map((p) => ({
    id: p.id,
    groupId: pub.id,
    name: publicName(p),
    userId: null,
    role: "member",
    removedAt: p.removed ? "1970-01-01T00:00:00.000Z" : null,
    createdAt: "1970-01-01T00:00:00.000Z",
    publicAgreed: true,
    readyUntil: null,
  }));
  return {
    group: {
      id: pub.id,
      name: pub.name,
      createdBy: null,
      defaultHalfLength: 4,
      winLimit: 3,
      inviteCode: "",
      joinApproval: false,
      banterBadges: false,
    chainFive: false,
      publicRequested: true,
      createdAt: "1970-01-01T00:00:00.000Z",
    },
    players,
    sessions: [],
    matches: pub.matches.map((m) => ({
      ...m,
      playedAt: new Date(m.playedAt).toISOString(),
      groupId: pub.id,
      sessionId: null,
      clubA: "",
      clubB: "",
      createdBy: null,
      updatedAt: "",
    })),
    joinRequests: [],
    games: [],
    cardResults: [],
  };
}

/** One line of text for the alt text and the page description. */
export function cardSummary(shared: Pick<SharedCard, "card" | "groupName">): string {
  const c = shared.card;
  if (c.kind === "result") {
    const a = c.sideA.map((p) => p.name).join(" & ");
    const b = c.sideB.map((p) => p.name).join(" & ");
    return `${a} ${c.goalsA}-${c.goalsB} ${b} · ${shared.groupName}`;
  }
  if (c.kind === "player") return `@${c.username} on ${shared.groupName}: rating ${c.rating}`;
  if (c.kind === "rank") return `@${c.username} is ${c.rank} of ${c.of} (${c.scope})`;
  if (c.kind === "recap") return `${shared.groupName} game night, ${shortDate(c.startedAt)}: ${c.matches} ${c.matches === 1 ? "match" : "matches"}`;
  if (c.kind === "year") return `${shared.groupName}: ${c.year} in review`;
  return `${c.name}'s ${monthName(c.season)} season in ${shared.groupName}`;
}


/** Awards shown on a year card: the image has room for four. */
export const YEAR_CARD_AWARDS = 4;

/** The group's year as a card, or null when nothing was played that year. */
export function yearCard(data: GroupData, year: number): YearCard | null {
  const review = yearInReview(data, year);
  if (!review.matches && !review.cardGames && !review.chainGames) return null;
  const name = names(data);
  const r = review.rivalry;
  return {
    kind: "year",
    year,
    matches: review.matches,
    goals: review.goals,
    nights: review.nights,
    cardGames: review.cardGames,
    players: review.players.length,
    awards: review.awards.slice(0, YEAR_CARD_AWARDS).map((a) => ({ id: a.id, title: a.title, names: join(a.playerIds.map(name)), value: a.value })),
    rivalry: r ? { a: name(r.a), b: name(r.b), played: r.played, winsA: r.winsA, winsB: r.winsB, draws: r.draws } : null,
  };
}
