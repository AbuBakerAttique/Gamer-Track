// Types for GameNight's data (as read from Supabase) and for what the screens show.
import type { CardResult, Game } from "./card-games";
import type { ChainResult, ChainState } from "./chain";

export type Mode = "fair" | "winner" | "round_robin" | "random";
export type Size = 1 | 2;
export type Role = "admin" | "member";
export type Side = "a" | "b";

export type Profile = {
  id: string;
  username: string;
  displayName: string;
  createdAt: string;
  /** On the global table: their group 1v1 games against other public players count there. */
  publicProfile: boolean;
};

export type GroupRow = {
  id: string;
  name: string;
  createdBy: string | null;
  defaultHalfLength: number;
  winLimit: number;
  inviteCode: string;
  joinApproval: boolean;
  banterBadges: boolean;
  /** Chain Five is turned on for the group (Settings). */
  chainFive: boolean;
  /** An admin asked for the public page. It is live only once every member with an account agrees. */
  publicRequested: boolean;
  createdAt: string;
};

export type Player = {
  id: string;
  groupId: string;
  name: string;
  /** null means a guest: a name typed in by an admin, with no account. */
  userId: string | null;
  role: Role;
  removedAt: string | null;
  createdAt: string;
  /** This player's account agreed to the public page. Cleared when the player changes hands. */
  publicAgreed: boolean;
  /** "Ready to play" online until this time (3 hours), or null. */
  readyUntil: string | null;
};

export type Session = {
  id: string;
  groupId: string;
  mode: Mode;
  size: Size;
  /** Present players, in the order they were ticked. */
  present: string[];
  /** Left out of the next suggestion once. Cleared when a match is saved. */
  skipped: string[];
  /** Player id -> number of session matches already played when they were ticked present. */
  arrivals: Record<string, number>;
  startedAt: string;
  endedAt: string | null;
};

export type Match = {
  id: string;
  groupId: string;
  sessionId: string | null;
  sideA: string[];
  sideB: string[];
  goalsA: number;
  goalsB: number;
  halfLength: number;
  clubA: string;
  clubB: string;
  /** Noted when a draw went to penalties. Gives the shootout winner 1 extra Goal Point; ratings treat it as a draw. */
  penaltyWinner: Side | null;
  /** The shootout score, when one was entered. Never counts as goals. */
  penaltiesA?: number | null;
  penaltiesB?: number | null;
  playedAt: string;
  createdBy: string | null;
  updatedAt: string;
  /** Set when an opponent confirmed or an admin settled. Matches also count as confirmed 24 hours after they were played. */
  confirmedAt?: string | null;
  /** Set while a player disputes the result. A disputed match is left out of ratings until an admin settles it. */
  disputedAt?: string | null;
  disputedBy?: string | null;
  disputeGoalsA?: number | null;
  disputeGoalsB?: number | null;
  disputeNote?: string;
};

export type JoinRequest = {
  id: string;
  groupId: string;
  userId: string;
  claimPlayerId: string | null;
  createdAt: string;
};

/** Everything about one group, as read from Supabase. Ratings are worked out from it. */
export type GroupData = {
  group: GroupRow;
  /** Including removed players, who keep their matches. */
  players: Player[];
  sessions: Session[];
  matches: Match[];
  /** Admins only; empty for members. */
  joinRequests: JoinRequest[];
  /** The group's card games (football is built in and not listed), including removed ones. */
  games: Game[];
  cardResults: CardResult[];
  /**
   * The group's Chain Five game (the open one, else the last) and the user's hand; null with no game,
   * undefined when the database has no Chain Five yet (its migration is not pushed).
   */
  chain?: ChainState;
  /** Chain Five games that were won, for the points table. Empty when the database has no Chain Five yet. */
  chainResults?: ChainResult[];
};

/** A table row. Ratings start at 0 each season. */
export type Row = {
  playerId: string;
  rating: number;
  goalPoints: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  adjustedFor: number;
  adjustedAgainst: number;
  adjustedDiff: number;
  /** Rating change in tonight's session, 0 when there is none. */
  tonight: number;
};

/** Players with fewer than 3 matches are listed under the ranked ones. */
export type Table = { ranked: Row[]; unranked: Row[] };
export type Tables = Record<"1v1" | "2v2", Table>;

export type StreakSet = {
  win: number;
  unbeaten: number;
  weekly: number;
  bestWin: number;
  bestUnbeaten: number;
  bestWeekly: number;
};
export type Streaks = Record<"1v1" | "2v2", StreakSet>;

export type TitleName =
  | "Champion"
  | "On Fire"
  | "Golden Boot"
  | "Top Scorer"
  | "Brick Wall"
  | "Giant Killer"
  | "Grinder"
  | "Best Duo"
  | "Wooden Spoon";

export type Title = { name: TitleName; size: Size; holders: string[] };
export type EarnedBadge = { name: string; detail?: string };

export type Suggestion = {
  sideA: string[];
  sideB: string[];
  reason: string;
  /** 2v2 only: the two teams' average ratings. */
  teamRatings?: [number, number];
};

export type QueueEntry = { playerId: string; played: number };

export type MatchView = Match & {
  /** Rating change for each player on side A in the match's season table. */
  change: number;
  /** Rating change for each player on side B (both sides can gain: points come from goals scored). */
  changeB: number;
};

export type PlayerView = {
  id: string;
  name: string;
  username: string | null;
  role: Role;
  guest: boolean;
  matches: number;
  removed: boolean;
};

export type GroupSummary = {
  id: string;
  name: string;
  players: number;
  live: boolean;
  role: Role;
  /** 1-based rank in this season's 1v1 rating table, null when not ranked yet. */
  rank: number | null;
  rankedCount: number;
  rating: number | null;
};

export type SeasonSummary = { season: string; champions: Partial<Record<"1v1" | "2v2", string>> };

export type GroupView = {
  id: string;
  name: string;
  role: Role;
  /** The caller's player id in this group. */
  me: string;
  defaultHalfLength: number;
  winLimit: number;
  joinApproval: boolean;
  banterBadges: boolean;
  chainFive: boolean;
  /** Only sent to admins. */
  inviteCode: string | null;
  players: PlayerView[];
  /** Only sent to admins. */
  removedPlayers: PlayerView[];
  matches: MatchView[];
  session: Session | null;
  lastSession: { session: Session; matches: string[] } | null;
  suggestion: Suggestion | null;
  /** Round robin only: every pair has played. */
  roundRobinDone: boolean;
  waiting: QueueEntry[];
  season: string;
  seasons: SeasonSummary[];
  tables: { season: Tables; allTime: Tables };
  streaks: Record<string, Streaks>;
  /** Weeks in a row in which the group played at least one match. */
  groupWeeklyStreak: number;
  /** Longest win streak this season, per table. */
  longestWinStreak: Record<"1v1" | "2v2", { playerIds: string[]; length: number } | null>;
  titles: Title[];
  publicPage: PublicPageState;
  /** Unconfirmed matches the caller can confirm or dispute, newest first. */
  toConfirm: string[];
  /** Disputed matches, newest first. Admins settle them. */
  disputed: string[];
  /** Players ready to play online now, soonest to expire last. */
  ready: { playerId: string; until: string }[];
  /** For the caller when they are ready: the suggested opponent and why. */
  readySuggestion: { playerId: string; reason: string } | null;
  /** Only sent to admins. */
  joinRequests: (JoinRequest & { username: string; claimName: string | null })[];
};

export type PlayerPage = {
  player: PlayerView;
  ratings: Record<"1v1" | "2v2", { season: number | null; allTime: number | null }>;
  record: Record<"1v1" | "2v2", { played: number; won: number; drawn: number; lost: number }>;
  streaks: Streaks;
  titles: Title[];
  badges: EarnedBadge[];
  headToHead: { played: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number } | null;
  recent: MatchView[];
};

export type InvitePreview = { name: string; members: number; live: boolean };

export type JoinResult = { status: "joined" | "member" | "pending"; groupId: string };

export type Claimable = { id: string; name: string; matches: number };

/** The public page as the group sees it. */
export type PublicPageState = {
  requested: boolean;
  /** Requested, and every member with an account has agreed. */
  live: boolean;
  /** The caller has agreed. */
  agreed: boolean;
  /** Members with an account who have not agreed yet. */
  waiting: { playerId: string; name: string; username: string | null }[];
};
