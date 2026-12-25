import { earnedBadges, titlesFor, type Champion } from "./badges";
import { suggest, DEFAULT_WIN_LIMIT } from "./queue";
import { START, replay, seasonOf, sizeOf, toTable, type Replay } from "./rankings";
import { canConfirm, countable } from "./confirm";
import { levelOf, playerOf } from "./permissions";
import { readyOpponent, readyPlayers } from "./ready";
import { groupWeekly, longestWinStreak, resultFor, streaksFor } from "./streaks";
import type {
  GroupData,
  GroupSummary,
  GroupView,
  Match,
  MatchView,
  Player,
  PlayerPage,
  PlayerView,
  Profile,
  PublicPageState,
  SeasonSummary,
  Size,
  Tables,
  Title,
} from "./types";

const label = (size: Size) => (size === 1 ? "1v1" : "2v2");

export const liveSession = (data: GroupData) => data.sessions.find((s) => !s.endedAt) ?? null;

/**
 * Everything worked out from the match history of one group. Disputed matches are left out
 * until an admin settles them (PLAN.md "Matches"); `data` here is the group without them.
 */
export class Stats {
  readonly season: string;
  readonly active: Player[];
  readonly listed: Set<string>;
  readonly data: GroupData;
  private replays = new Map<string, Replay>();

  constructor(
    data: GroupData,
    readonly now: string,
  ) {
    this.data = countable(data);
    this.season = seasonOf(now);
    this.active = data.players.filter((p) => !p.removedAt);
    this.listed = new Set(this.active.map((p) => p.id));
  }

  matchesIn(season: string | null) {
    return season ? this.data.matches.filter((m) => seasonOf(m.playedAt) === season) : this.data.matches;
  }

  /** Replay of a season (or all time when null) for one match size, cached. */
  replay(season: string | null, size: Size): Replay {
    const key = `${season}:${size}`;
    if (!this.replays.has(key)) {
      const sessionId = liveSession(this.data)?.id ?? null;
      this.replays.set(key, replay(this.data.players.map((p) => p.id), this.matchesIn(season), size, sessionId));
    }
    return this.replays.get(key)!;
  }

  tables(season: string | null): Tables {
    return {
      "1v1": toTable(this.replay(season, 1).rows.values(), this.listed),
      "2v2": toTable(this.replay(season, 2).rows.values(), this.listed),
    };
  }

  /** Rating change of a match in its own season's table. */
  change(m: Match) {
    return this.replay(seasonOf(m.playedAt), sizeOf(m)).changes.get(m.id) ?? 0;
  }

  /** Side B's rating change of a match in its own season's table. */
  changeB(m: Match) {
    return this.replay(seasonOf(m.playedAt), sizeOf(m)).changesB.get(m.id) ?? 0;
  }

  matchView(m: Match): MatchView {
    return { ...m, change: Math.round(this.change(m)), changeB: Math.round(this.changeB(m)) };
  }

  /** Past seasons, newest first, with the champion of each table. */
  seasons(): SeasonSummary[] {
    const seasons = [...new Set(this.data.matches.map((m) => seasonOf(m.playedAt)))].filter((s) => s < this.season).sort().reverse();
    return seasons.map((season) => {
      const champions: SeasonSummary["champions"] = {};
      for (const size of [1, 2] as const) {
        // Champions are kept even for players removed since; they were in the table that month.
        const all = new Set(this.data.players.map((p) => p.id));
        const top = toTable(this.replay(season, size).rows.values(), all).ranked[0];
        if (top) champions[label(size)] = top.playerId;
      }
      return { season, champions };
    });
  }

  champions(): Champion[] {
    return this.seasons().flatMap((s) =>
      (["1v1", "2v2"] as const).flatMap((key) =>
        s.champions[key] ? [{ season: s.season, size: (key === "1v1" ? 1 : 2) as Size, playerId: s.champions[key]! }] : [],
      ),
    );
  }

  titles(): Title[] {
    const seasonMatches = this.matchesIn(this.season);
    return ([1, 2] as const).flatMap((size) =>
      titlesFor({
        size,
        seasonMatches,
        season: this.replay(this.season, size),
        allMatches: this.data.matches,
        listed: this.listed,
        ranked: this.tables(this.season)[label(size)].ranked,
        banterBadges: this.data.group.banterBadges,
      }),
    );
  }

  matchCount(playerId: string) {
    return this.data.matches.filter((m) => resultFor(m, playerId) !== null).length;
  }
}

/**
 * Members are shown by first name. A member's name in a group starts as their username; while it
 * still is, their first name (when they have set one) takes its place. A name an admin chose, or a
 * guest's name they claimed, stays as it is.
 */
export function withFirstNames(data: GroupData, profiles: Map<string, Profile>): GroupData {
  return {
    ...data,
    players: data.players.map((p) => {
      const profile = p.userId ? profiles.get(p.userId) : undefined;
      return profile?.displayName && p.name === profile.username ? { ...p, name: profile.displayName } : p;
    }),
  };
}

export function playerView(p: Player, stats: Stats, profiles: Map<string, Profile>): PlayerView {
  return {
    id: p.id,
    name: p.name,
    username: p.userId ? (profiles.get(p.userId)?.username ?? null) : null,
    role: p.role,
    guest: !p.userId,
    matches: stats.matchCount(p.id),
    removed: !!p.removedAt,
  };
}

export function groupView(data: GroupData, userId: string, profiles: Map<string, Profile>, now: string): GroupView {
  const stats = new Stats(data, now);
  const me = playerOf(data, userId)!;
  const admin = levelOf(data, userId) === "admin";
  const session = liveSession(data);
  const { group } = data;
  const name = (id: string) => data.players.find((p) => p.id === id)?.name ?? "Someone";

  let queue: Pick<GroupView, "suggestion" | "waiting" | "roundRobinDone"> = { suggestion: null, waiting: [], roundRobinDone: false };
  if (session) {
    const ratings = stats.replay(stats.season, session.size).rows;
    queue = suggest({
      session: { ...session, present: session.present.filter((id) => stats.listed.has(id)) },
      matches: data.matches,
      name,
      rating: (id) => ratings.get(id)?.rating ?? START,
      winLimit: group.winLimit ?? DEFAULT_WIN_LIMIT,
    });
  }

  const ended = data.sessions.filter((s) => s.endedAt).sort((x, y) => y.endedAt!.localeCompare(x.endedAt!));
  const last = ended[0];
  const streaks = Object.fromEntries(stats.active.map((p) => [p.id, streaksFor(stats.data.matches, p.id, now)]));
  const nowMs = Date.parse(now);
  const toConfirm = [...data.matches].reverse().filter((m) => canConfirm(data, m, userId, now)).map((m) => m.id);
  const disputed = [...data.matches].reverse().filter((m) => m.disputedAt).map((m) => m.id);
  const ratings1v1 = stats.replay(stats.season, 1).rows;
  const readySuggestion = readyOpponent(data, me.id, now, (id) => ratings1v1.get(id)?.rating ?? START, name);

  return {
    id: group.id,
    name: group.name,
    role: me.role,
    me: me.id,
    defaultHalfLength: group.defaultHalfLength,
    winLimit: group.winLimit,
    joinApproval: group.joinApproval,
    banterBadges: group.banterBadges,
    chainFive: group.chainFive,
    inviteCode: admin ? group.inviteCode : null,
    players: stats.active.map((p) => playerView(p, stats, profiles)),
    removedPlayers: admin ? data.players.filter((p) => p.removedAt).map((p) => playerView(p, stats, profiles)) : [],
    matches: [...data.matches].reverse().map((m) => stats.matchView(m)),
    session,
    lastSession: last ? { session: last, matches: data.matches.filter((m) => m.sessionId === last.id).map((m) => m.id) } : null,
    ...queue,
    season: stats.season,
    seasons: stats.seasons(),
    tables: { season: stats.tables(stats.season), allTime: stats.tables(null) },
    streaks,
    groupWeeklyStreak: groupWeekly(data.matches, now),
    longestWinStreak: {
      "1v1": longestWinStreak(stats.matchesIn(stats.season), 1),
      "2v2": longestWinStreak(stats.matchesIn(stats.season), 2),
    },
    titles: stats.titles(),
    publicPage: publicPageState(data, me.id, profiles),
    toConfirm,
    disputed,
    ready: readyPlayers(data, new Date(nowMs).toISOString()),
    readySuggestion,
    joinRequests: admin
      ? data.joinRequests.map((r) => ({
          ...r,
          username: profiles.get(r.userId)?.username ?? "unknown",
          claimName: r.claimPlayerId ? name(r.claimPlayerId) : null,
        }))
      : [],
  };
}

/** Who has agreed to the public page. It is live only when every member with an account has. */
export function publicPageState(data: GroupData, meId: string, profiles: Map<string, Profile>): PublicPageState {
  const waiting = data.players.filter((p) => p.userId && !p.removedAt && !p.publicAgreed);
  const requested = data.group.publicRequested;
  return {
    requested,
    live: requested && waiting.length === 0,
    agreed: !!data.players.find((p) => p.id === meId)?.publicAgreed,
    waiting: waiting.map((p) => ({ playerId: p.id, name: p.name, username: profiles.get(p.userId!)?.username ?? null })),
  };
}

export function groupSummary(data: GroupData, userId: string, now: string): GroupSummary {
  const stats = new Stats(data, now);
  const me = playerOf(data, userId)!;
  const table = stats.tables(stats.season)["1v1"];
  const index = table.ranked.findIndex((r) => r.playerId === me.id);
  return {
    id: data.group.id,
    name: data.group.name,
    players: stats.active.length,
    live: !!liveSession(data),
    role: me.role,
    rank: index >= 0 ? index + 1 : null,
    rankedCount: table.ranked.length,
    rating: index >= 0 ? Math.round(table.ranked[index].rating) : null,
  };
}

export function playerPage(data: GroupData, playerId: string, viewerId: string, profiles: Map<string, Profile>, now: string): PlayerPage | null {
  const stats = new Stats(data, now);
  const player = data.players.find((p) => p.id === playerId);
  if (!player) return null;
  const viewer = playerOf(data, viewerId);
  const rating = (season: string | null, size: Size) => {
    const row = stats.replay(season, size).rows.get(playerId);
    return row && row.played > 0 ? Math.round(row.rating) : null;
  };
  const record = (size: Size) => {
    const row = stats.replay(null, size).rows.get(playerId);
    return { played: row?.played ?? 0, won: row?.won ?? 0, drawn: row?.drawn ?? 0, lost: row?.lost ?? 0 };
  };
  const mine = stats.data.matches.filter((m) => resultFor(m, playerId) !== null);
  const recentAll = data.matches.filter((m) => resultFor(m, playerId) !== null);

  let headToHead: PlayerPage["headToHead"] = null;
  if (viewer && viewer.id !== playerId) {
    // Matches where the two were on opposite sides, from the viewer's side.
    const against = mine.filter(
      (m) => (m.sideA.includes(viewer.id) && m.sideB.includes(playerId)) || (m.sideB.includes(viewer.id) && m.sideA.includes(playerId)),
    );
    headToHead = { played: against.length, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0 };
    for (const m of against) {
      const r = resultFor(m, viewer.id);
      if (r === 1) headToHead.won += 1;
      else if (r === 0) headToHead.lost += 1;
      else headToHead.drawn += 1;
      const mineA = m.sideA.includes(viewer.id);
      headToHead.goalsFor += mineA ? m.goalsA : m.goalsB;
      headToHead.goalsAgainst += mineA ? m.goalsB : m.goalsA;
    }
  }

  return {
    player: playerView(player, stats, profiles),
    ratings: {
      "1v1": { season: rating(stats.season, 1), allTime: rating(null, 1) },
      "2v2": { season: rating(stats.season, 2), allTime: rating(null, 2) },
    },
    record: { "1v1": record(1), "2v2": record(2) },
    streaks: streaksFor(stats.data.matches, playerId, now),
    titles: stats.titles().filter((t) => t.holders.includes(playerId)),
    badges: earnedBadges(playerId, stats.data.matches, data.sessions, stats.champions(), now),
    headToHead,
    recent: [...recentAll].reverse().slice(0, 10).map((m) => stats.matchView(m)),
  };
}

/** Tables of one past season, or all time with season "all". */
export function seasonTables(data: GroupData, season: string, now: string): Tables {
  const stats = new Stats(data, now);
  return stats.tables(season === "all" ? null : season);
}
