// Reads and writes GameNight data in Supabase. Reads go straight to the tables, limited by
// row-level security; every change is a database function that checks the rules
// (supabase/migrations/20261221170000_rules.sql).
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Claimable,
  GroupData,
  GroupRow,
  InvitePreview,
  JoinRequest,
  JoinResult,
  Match,
  Mode,
  Player,
  Profile,
  Session,
  Side,
} from "./game/types";
import type { PublicGroupData, PublicGroupSummary, SharedCard } from "./game/cards";
import type { Challenge, GlobalData, MyGlobal } from "./game/global";
import type { CardResult, Game, GameFormat } from "./game/card-games";
import type { ChainGame, ChainLine, ChainResult, ChainState } from "./game/chain";

/** A friend, a request sent to you, or one you sent. */
export type Friend = { id: string; username: string; status: "friend" | "received" | "sent"; since: string };

type Row = Record<string, unknown>;
/** Fired after a change that the group list in the desktop rail shows: a name, or a session starting or ending. */
export const GROUPS_CHANGED = "gamenight:groups-changed";
const groupsChanged = <T>(done: Promise<T>) =>
  done.then((v) => {
    if (typeof window !== "undefined") window.dispatchEvent(new Event(GROUPS_CHANGED));
    return v;
  });

const iso = (v: unknown) => new Date(v as string).toISOString();
const isoOrNull = (v: unknown) => (v ? iso(v) : null);

const groupFrom = (r: Row, inviteCode: string | null): GroupRow => ({
  id: r.id as string,
  name: r.name as string,
  createdBy: r.created_by as string | null,
  defaultHalfLength: r.default_half_length as number,
  winLimit: r.win_limit as number,
  inviteCode: inviteCode ?? "",
  joinApproval: r.join_approval as boolean,
  banterBadges: r.banter_badges as boolean,
  chainFive: (r.chain_five as boolean) ?? false,
  publicRequested: (r.public_requested as boolean) ?? false,
  createdAt: iso(r.created_at),
});
const playerFrom = (r: Row): Player => ({
  id: r.id as string,
  groupId: r.group_id as string,
  name: r.name as string,
  userId: r.user_id as string | null,
  role: r.role as Player["role"],
  removedAt: isoOrNull(r.removed_at),
  createdAt: iso(r.created_at),
  publicAgreed: (r.public_agreed as boolean) ?? false,
  readyUntil: isoOrNull(r.ready_until),
});
const sessionFrom = (r: Row): Session => ({
  id: r.id as string,
  groupId: r.group_id as string,
  mode: r.mode as Mode,
  size: r.size === 2 ? 2 : 1,
  present: r.present as string[],
  skipped: r.skipped as string[],
  arrivals: (r.arrivals as Record<string, number>) ?? {},
  startedAt: iso(r.started_at),
  endedAt: isoOrNull(r.ended_at),
});
const matchFrom = (r: Row): Match => ({
  id: r.id as string,
  groupId: r.group_id as string,
  sessionId: r.session_id as string | null,
  sideA: r.side_a as string[],
  sideB: r.side_b as string[],
  goalsA: r.goals_a as number,
  goalsB: r.goals_b as number,
  halfLength: r.half_length as number,
  clubA: r.club_a as string,
  clubB: r.club_b as string,
  penaltyWinner: r.penalty_winner as Side | null,
  penaltiesA: (r.penalties_a as number | null) ?? null,
  penaltiesB: (r.penalties_b as number | null) ?? null,
  playedAt: iso(r.played_at),
  createdBy: r.created_by as string | null,
  updatedAt: iso(r.updated_at),
  confirmedAt: isoOrNull(r.confirmed_at),
  disputedAt: isoOrNull(r.disputed_at),
  disputedBy: (r.disputed_by as string | null) ?? null,
  disputeGoalsA: (r.dispute_goals_a as number | null) ?? null,
  disputeGoalsB: (r.dispute_goals_b as number | null) ?? null,
  disputeNote: (r.dispute_note as string) ?? "",
});
const requestFrom = (r: Row): JoinRequest => ({
  id: r.id as string,
  groupId: r.group_id as string,
  userId: r.user_id as string,
  claimPlayerId: r.claim_player_id as string | null,
  createdAt: iso(r.created_at),
});
const gameFrom = (r: Row): Game => ({
  id: r.id as string,
  groupId: r.group_id as string,
  name: r.name as string,
  format: r.format as GameFormat,
  archivedAt: isoOrNull(r.archived_at),
  createdAt: iso(r.created_at),
});
const cardResultFrom = (r: Row): CardResult => ({
  id: r.id as string,
  groupId: r.group_id as string,
  gameId: r.game_id as string,
  sessionId: r.session_id as string | null,
  placings: r.placings as string[],
  playedAt: iso(r.played_at),
  createdBy: r.created_by as string | null,
  updatedAt: iso(r.updated_at),
});
const profileFrom = (r: Row): Profile => ({
  id: r.id as string,
  username: r.username as string,
  displayName: (r.display_name as string) ?? "",
  createdAt: iso(r.created_at),
  publicProfile: !!r.public_profile,
});

/** An error from Supabase, with the database's own message and a status like the HTTP ones. */
export class DataError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 403 | 404 | 409 | 500,
    /** The database's or the API's error code; none when the request never got an answer. */
    readonly code = "",
  ) {
    super(message);
  }
}

/** One error in the error reports, over the days asked for. */
export type ErrorSummary = {
  fingerprint: string;
  source: "data" | "page" | "server";
  message: string;
  code: string;
  path: string;
  detail: string;
  version: string;
  count: number;
  /** Times today (UTC); null when not today. */
  today: number | null;
  days: number;
  first_seen: string;
  last_seen: string;
};

/** What a match form sends. */
export type MatchFields = Pick<Match, "sideA" | "sideB" | "goalsA" | "goalsB" | "halfLength" | "clubA" | "clubB" | "penaltyWinner" | "penaltiesA" | "penaltiesB">;

const matchArgs = (m: MatchFields) => ({
  side_a: m.sideA,
  side_b: m.sideB,
  goals_a: m.goalsA,
  goals_b: m.goalsB,
  half_length: m.halfLength,
  club_a: m.clubA,
  club_b: m.clubB,
  penalty_winner: m.penaltyWinner,
  // Sent only with a shootout score, so a database without the columns still takes the rest.
  ...(m.penaltiesA != null && m.penaltiesB != null ? { penalties_a: m.penaltiesA, penalties_b: m.penaltiesB } : {}),
});

const STATUS: Record<string, DataError["status"]> = { P0002: 404, "42501": 403, "23505": 409, "22023": 400, PGRST301: 401 };

/** Told of every unexpected database error: the browser sets it to report them (ErrorReporter). */
let unexpected: ((error: { message: string; code: string }) => void) | null = null;
export function onUnexpectedDataError(listener: typeof unexpected) {
  unexpected = listener;
}

function check<T>(result: { data: T; error: { code?: string; message: string } | null }): T {
  if (result.error) {
    const status = STATUS[result.error.code ?? ""] ?? 500;
    // With a code, the database answered and refused: a real fault, such as a missing table.
    // Without one the request never got an answer (no connection), which isn't the app's fault.
    if (status === 500 && result.error.code) unexpected?.({ message: result.error.message, code: result.error.code });
    const message = status === 500 ? "Something went wrong. Check your connection and try again." : result.error.message;
    if (message === "Sign in to continue") throw new DataError(message, 401, result.error.code ?? "");
    throw new DataError(message, status, result.error.code ?? "");
  }
  return result.data;
}

const chainGameFrom = (r: Row): ChainGame => ({
  id: r.id as string,
  groupId: r.group_id as string,
  createdBy: (r.created_by as string | null) ?? null,
  status: r.status as ChainGame["status"],
  teams: r.teams as number,
  seats: r.seats as string[],
  turn: r.turn as number,
  board: r.board as string[],
  locked: r.locked as number[],
  lines: r.lines as ChainGame["lines"],
  discards: (r.discards as Record<string, string>) ?? {},
  deckLeft: r.deck_left as number,
  winner: (r.winner as number | null) ?? null,
  lastMove: (r.last_move as ChainGame["lastMove"]) ?? null,
  deadUsed: !!r.dead_used,
  createdAt: iso(r.created_at),
  finishedAt: r.finished_at ? iso(r.finished_at) : null,
  // No limit until the database has the turn timer (20261229120000_chain_turn_timer.sql).
  turnLimit: (r.turn_limit as number | null | undefined) ?? null,
  turnStartedAt: iso(r.turn_started_at ?? r.updated_at ?? r.created_at),
});

const GROUP_COLUMNS = "id, name, created_by, default_half_length, win_limit, join_approval, banter_badges, public_requested, chain_five, created_at";

/** Calls that may queue a push notification for someone (see 20261223220000_push_notifications.sql). */
const NOTIFIES = new Set([
  "send_friend_request",
  "respond_friend_request",
  "send_challenge",
  "respond_challenge",
  "enter_challenge_result",
  "dispute_match",
  "join_group",
  "chain_start",
  "chain_play",
  "chain_skip",
]);

export function gameData(db: SupabaseClient, options: { afterNotify?: () => void } = {}) {
  const rpc = async <T = null>(fn: string, args: Record<string, unknown> = {}) => {
    const result = check(await db.rpc(fn, args)) as T;
    if (NOTIFIES.has(fn)) options.afterNotify?.();
    return result;
  };

  async function myProfile(userId: string): Promise<Profile | null> {
    const row = check(await db.from("profiles").select("*").eq("id", userId).maybeSingle());
    return row ? profileFrom(row) : null;
  }

  async function profiles(ids: string[]): Promise<Map<string, Profile>> {
    if (!ids.length) return new Map();
    const rows = check(await db.from("profiles").select("*").in("id", ids)) as Row[];
    return new Map(rows.map((r) => [r.id as string, profileFrom(r)]));
  }

  /** The groups the user can read, which row-level security limits to their own. */
  async function myGroupIds(userId: string): Promise<string[]> {
    const rows = check(await db.from("players").select("group_id").eq("user_id", userId).is("removed_at", null)) as Row[];
    return rows.map((r) => r.group_id as string);
  }

  /** Everything about one group, or null when it does not exist or is not the user's. */
  async function group(id: string, userId: string): Promise<GroupData | null> {
    const [g, players, sessions, matches, requests, games, cardResults, chain, chainResults] = await Promise.all([
      db.from("groups").select(GROUP_COLUMNS).eq("id", id).maybeSingle(),
      db.from("players").select("*").eq("group_id", id).order("created_at"),
      db.from("sessions").select("*").eq("group_id", id).order("started_at"),
      db.from("matches").select("*").eq("group_id", id).order("played_at"),
      db.from("join_requests").select("*").eq("group_id", id).order("created_at"),
      db.from("games").select("*").eq("group_id", id).order("created_at"),
      db.from("card_results").select("*").eq("group_id", id).order("played_at"),
      chainState(id, userId),
      chainResultsOf(id),
    ]);
    const row = check(g) as Row | null;
    if (!row) return null;
    const playerRows = (check(players) as Row[]).map(playerFrom);
    // Only admins can read the invite code.
    const admin = playerRows.some((p) => p.userId === userId && p.role === "admin" && !p.removedAt);
    const code = admin ? await rpc<string>("invite_code", { g: id }) : null;
    return {
      group: groupFrom(row, code),
      players: playerRows,
      sessions: (check(sessions) as Row[]).map(sessionFrom),
      matches: (check(matches) as Row[]).map(matchFrom),
      joinRequests: (check(requests) as Row[]).map(requestFrom),
      games: (check(games) as Row[]).map(gameFrom),
      cardResults: (check(cardResults) as Row[]).map(cardResultFrom),
      chain,
      chainResults,
    };
  }

  /** The group's won Chain Five games, for the points table. Empty, never an error, without Chain Five. */
  async function chainResultsOf(groupId: string): Promise<ChainResult[]> {
    const games = await db
      .from("chain_games")
      .select("id, seats, teams, lines, winner, finished_at")
      .eq("group_id", groupId)
      .eq("status", "done")
      .not("winner", "is", null)
      .order("finished_at");
    if (games.error) return [];
    return (games.data as Row[]).map((r) => ({
      id: r.id as string,
      seats: r.seats as string[],
      teams: r.teams as number,
      lines: (r.lines as ChainLine[]) ?? [],
      winner: r.winner as number,
      finishedAt: iso(r.finished_at),
    }));
  }

  /**
   * The group's Chain Five game: the open one, else the last finished one, with the user's hand.
   * Undefined, never an error, when the database has no Chain Five yet, so the group still loads.
   */
  async function chainState(groupId: string, userId: string): Promise<ChainState | undefined> {
    const games = await db.from("chain_games").select("*").eq("group_id", groupId).order("created_at", { ascending: false }).limit(1);
    if (games.error) return undefined;
    const row = (games.data as Row[])[0];
    if (!row) return null;
    const hand = await db.from("chain_hands").select("cards").eq("game_id", row.id).eq("user_id", userId).maybeSingle();
    return { game: chainGameFrom(row), hand: ((hand.data as Row | null)?.cards as string[]) ?? [] };
  }

  /** The user's groups for the desktop sidebar: names and whether a night is live. Light: no matches. */
  async function myGroupsBrief(): Promise<{ id: string; name: string; live: boolean }[]> {
    const [groups, live] = await Promise.all([db.from("groups").select("id, name"), db.from("sessions").select("group_id").is("ended_at", null)]);
    const liveIds = new Set((check(live) as Row[]).map((r) => r.group_id as string));
    return (check(groups) as Row[])
      .map((r) => ({ id: r.id as string, name: r.name as string, live: liveIds.has(r.id as string) }))
      .sort((x, y) => x.name.localeCompare(y.name));
  }

  return {
    myProfile,
    myGroupsBrief,
    profiles,
    myGroupIds,
    group,
    setUsername: (username: string) => rpc("set_username", { username }),
    setFirstName: (firstName: string) => rpc("set_first_name", { first_name: firstName }),
    deleteAccount: () => rpc("delete_account"),

    chainCreate: (g: string) => rpc<string>("chain_create", { g }),
    chainJoin: (game: string) => rpc("chain_join", { game }),
    chainLeave: (game: string) => rpc("chain_leave", { game }),
    chainStart: (game: string, teams: number) => rpc("chain_start", { game, teams }),
    chainEnd: (game: string) => rpc("chain_end", { game }),
    chainPlay: (game: string, card: string, cell: number) => rpc("chain_play", { game, card, cell }),
    chainDeadCard: (game: string, card: string) => rpc("chain_dead_card", { game, card }),
    chainSkip: (game: string) => rpc("chain_skip", { game }),
    chainSetTurnLimit: (game: string, minutes: number | null) => rpc("chain_set_turn_limit", { game, minutes }),

    createGroup: (name: string, guests: string[]) => rpc<string>("create_group", { name, guests }),
    updateGroup: (g: GroupRow) =>
      groupsChanged(rpc("update_group", {
        g: g.id,
        name: g.name,
        default_half_length: g.defaultHalfLength,
        win_limit: g.winLimit,
        join_approval: g.joinApproval,
        banter_badges: g.banterBadges,
      })),
    deleteGroup: (g: string) => rpc("delete_group", { g }),
    leaveGroup: (g: string) => rpc("leave_group", { g }),
    resetInvite: (g: string) => rpc<string>("reset_invite", { g }),

    addPlayer: (g: string, name: string) => rpc<string>("add_player", { g, name }),
    renamePlayer: (id: string, name: string) => rpc("rename_player", { player_id: id, name }),
    makeAdmin: (id: string) => rpc("make_admin", { player_id: id }),
    removePlayer: (id: string) => rpc("remove_player", { player_id: id }),
    restorePlayer: (id: string) => rpc("restore_player", { player_id: id }),
    unlinkPlayer: (id: string) => rpc("unlink_player", { player_id: id }),

    saveMatch: (g: string, matchId: string | null, m: MatchFields) => rpc<string>("save_match", { g, match_id: matchId, ...matchArgs(m) }),
    /**
     * A new match with the id the phone chose and when it was played: sending it again (a retry
     * after a dropped connection, or from the outbox) saves it once. A database without
     * save_match_once yet (PGRST202) gets a plain save.
     */
    saveMatchOnce: async (g: string, m: MatchFields, clientId: string, played: string) => {
      try {
        return await rpc<string>("save_match_once", { g, client_id: clientId, played, ...matchArgs(m) });
      } catch (e) {
        if (!(e instanceof DataError && e.code === "PGRST202")) throw e;
        return rpc<string>("save_match", { g, match_id: null, ...matchArgs(m) });
      }
    },
    deleteMatch: (id: string) => rpc("delete_match", { match_id: id }),

    setSession: (g: string, mode: Mode, size: 1 | 2, present: string[]) => groupsChanged(rpc("set_session", { g, mode, size, present })),
    setPresence: (g: string, here: boolean) => rpc("set_presence", { g, here }),
    skip: (g: string, players: string[]) => rpc("skip_players", { g, players }),
    endSession: (g: string) => groupsChanged(rpc("end_session", { g })),

    invitePreview: (code: string) => rpc<InvitePreview>("invite_preview", { code }),
    claimable: (code: string) =>
      rpc<{ groupId: string | null; removed: boolean; pending: boolean; joinApproval: boolean; guests: Claimable[] }>("invite_claimable", { code }),
    join: (code: string, claimPlayerId: string | null) => rpc<JoinResult>("join_group", { code, claim_player_id: claimPlayerId }),
    approve: (id: string) => rpc("approve_request", { request_id: id }),
    reject: (id: string) => rpc("reject_request", { request_id: id }),

    setChainFive: (g: string, on: boolean) => rpc("set_chain_five", { g, turn_on: on }),
    setPublicPage: (g: string, on: boolean) => rpc("set_public_page", { g, turn_on: on }),
    agreePublicPage: (g: string, agree: boolean) => rpc("agree_public_page", { g, agree }),

    // Step 10: confirmation, disputes, merging.
    confirmMatch: (id: string) => rpc("confirm_match", { match_id: id }),
    disputeMatch: (id: string, goalsA: number, goalsB: number, note: string) =>
      rpc("dispute_match", { match_id: id, goals_a: goalsA, goals_b: goalsB, note }),
    settleDispute: (id: string, choice: "keep" | "disputed" | "other", goalsA?: number, goalsB?: number) =>
      rpc("settle_dispute", { match_id: id, choice, goals_a: goalsA ?? null, goals_b: goalsB ?? null }),
    mergePlayers: (fromId: string, intoId: string) => rpc("merge_players", { from_id: fromId, into_id: intoId }),

    // Card games.
    addGame: (g: string, name: string, format: GameFormat) => rpc<string>("add_game", { g, name, format }),
    renameGame: (id: string, name: string) => rpc("rename_game", { game_id: id, name }),
    removeGame: (id: string) => rpc("remove_game", { game_id: id }),
    restoreGame: (id: string) => rpc("restore_game", { game_id: id }),
    saveCardResult: (g: string, resultId: string | null, gameId: string, placings: string[]) =>
      rpc<string>("save_card_result", { g, result_id: resultId, game_id: gameId, placings }),
    /** A new card game result, saved once however often it is sent (see saveMatchOnce). */
    saveCardResultOnce: async (g: string, gameId: string, placings: string[], clientId: string, played: string) => {
      try {
        return await rpc<string>("save_card_result_once", { g, client_id: clientId, played, game_id: gameId, placings });
      } catch (e) {
        if (!(e instanceof DataError && e.code === "PGRST202")) throw e;
        return rpc<string>("save_card_result", { g, result_id: null, game_id: gameId, placings });
      }
    },
    deleteCardResult: (id: string) => rpc("delete_card_result", { result_id: id }),

    // Step 11: ready to play.
    setReady: (g: string, ready: boolean) => rpc("set_ready", { g, ready }),

    // Step 12: global.
    myGlobal: () => rpc<MyGlobal>("my_global"),
    confirmAdult: () => rpc("confirm_adult"),
    setGlobalProfile: (publicProfile: boolean, country: string, psnId: string) =>
      rpc("set_global_profile", { public_profile: publicProfile, country, psn_id: psnId }),
    globalData: () => rpc<GlobalData>("global_data"),
    myChallenges: () => rpc<Challenge[]>("my_challenges"),
    /** Whether this account can see error reports (public.app_admins). False on a database without them. */
    isAppAdmin: () => rpc<boolean>("is_app_admin").catch((e: DataError) => (e.code === "PGRST202" ? false : Promise.reject(e))),
    /** The errors of the last few days, for app admins. */
    errorSummary: (days = 7) => rpc<ErrorSummary[]>("error_summary", { days }),
    sendChallenge: (username: string, halfLength: number) => rpc<string>("send_challenge", { username, half_length: halfLength }),
    respondChallenge: (id: string, accept: boolean) => rpc("respond_challenge", { challenge_id: id, accept }),
    cancelChallenge: (id: string) => rpc("cancel_challenge", { challenge_id: id }),
    enterChallengeResult: (id: string, myGoals: number, theirGoals: number) =>
      rpc("enter_challenge_result", { challenge_id: id, my_goals: myGoals, their_goals: theirGoals }),
    confirmChallengeResult: (id: string, agree: boolean) => rpc("confirm_challenge_result", { challenge_id: id, agree }),
    block: (username: string, block = true) => rpc("block_user", { username, block }),
    myBlocks: () => rpc<string[]>("my_blocks"),
    report: (username: string, reason: string, challengeId: string | null = null) => rpc("report_user", { username, reason, challenge_id: challengeId }),

    // Friends.
    myFriends: () => rpc<Friend[]>("my_friends"),
    searchUsernames: (prefix: string) => rpc<string[]>("search_usernames", { prefix }),
    sendFriendRequest: (username: string) => rpc<"sent" | "accepted">("send_friend_request", { username }),
    respondFriendRequest: (id: string, accept: boolean) => rpc("respond_friend_request", { request_id: id, accept }),
    removeFriend: (username: string) => rpc("remove_friend", { username }),
    addFriendToGroup: (g: string, username: string) => rpc<string>("add_friend_to_group", { g, username }),

    // Public: these work signed out.
    publicGroups: () => rpc<PublicGroupSummary[]>("public_groups"),
    publicGroup: (id: string) => rpc<PublicGroupData>("public_group", { g: id }),
    sharedCard: (code: string) => rpc<SharedCard>("share_card", { code }),
  };
}

export type GameData = ReturnType<typeof gameData>;
