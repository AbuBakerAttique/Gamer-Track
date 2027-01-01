// Builds and saves shared cards on the server (supabase/migrations/20261223150000_server_built_cards.sql).
//
// The phone only says what to share. Here the caller's access token is checked, the data is
// read as that user (row-level security applies, so a stranger reads nothing), the card is
// worked out with the app's own code, and it is saved with the secret key. A phone cannot
// send card content any more, so a card always shows real results.
import { createClient } from "@supabase/supabase-js";
import { countryName } from "../countries";
import { DataError, gameData } from "../data";
import { recapCard, resultCard, seasonCard, yearCard, type Card } from "../game/cards";
import { globalTable, type GlobalData } from "../game/global";

/** What the phone asks for. */
export type ShareRequest =
  | { kind: "result" | "recap"; groupId: string; ref: string }
  | { kind: "season"; groupId: string; season: string; playerId: string }
  | { kind: "year"; groupId: string; year: number }
  | { kind: "player" | "rank" };

export type ShareConfig = { url: string; publishableKey: string; secretKey: string };

export function shareConfig(): ShareConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  return url && publishableKey && secretKey ? { url, publishableKey, secretKey } : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SEASON = /^\d{4}-\d{2}$/;

/** Checks the request's shape; anything else is refused before touching the database. */
export function parseShareRequest(body: unknown): ShareRequest {
  const b = (body ?? {}) as Record<string, unknown>;
  const str = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : "");
  switch (b.kind) {
    case "result":
    case "recap":
      if (UUID.test(str("groupId")) && UUID.test(str("ref"))) return { kind: b.kind, groupId: str("groupId"), ref: str("ref") };
      break;
    case "season":
      if (UUID.test(str("groupId")) && SEASON.test(str("season")) && UUID.test(str("playerId"))) {
        return { kind: "season", groupId: str("groupId"), season: str("season"), playerId: str("playerId") };
      }
      break;
    case "year":
      if (UUID.test(str("groupId")) && Number.isInteger(b.year) && (b.year as number) >= 2000 && (b.year as number) <= 2100) {
        return { kind: "year", groupId: str("groupId"), year: b.year as number };
      }
      break;
    case "player":
    case "rank":
      return { kind: b.kind };
  }
  throw new DataError("Unknown card", 400);
}

/** Builds the card the caller asked for from real data, saves it, and returns its code. */
export async function createShare(config: ShareConfig, accessToken: string, request: ShareRequest): Promise<string> {
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const asUser = createClient(config.url, config.publishableKey, { ...options, global: { headers: { Authorization: `Bearer ${accessToken}` } } });
  const { data: who, error } = await asUser.auth.getUser(accessToken);
  if (error || !who.user) throw new DataError("Sign in to continue", 401);
  const userId = who.user.id;
  const read = gameData(asUser);
  const server = createClient(config.url, config.secretKey, options);

  const save = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await server.rpc(fn, { uid: userId, ...args });
    if (error) {
      const codes: Record<string, DataError["status"]> = { P0002: 404, "42501": 403, "23505": 409, "22023": 400 };
      const status = codes[error.code] ?? 500;
      throw new DataError(status === 500 ? "The card could not be saved. Try again." : error.message, status);
    }
    return data as string;
  };

  if (request.kind === "player" || request.kind === "rank") {
    const me = await read.myProfile(userId);
    if (!me) throw new DataError("Choose a username first", 404);
    const rows = globalTable((await asUser.rpc("global_data")).data as GlobalData);
    const row = rows.find((r) => r.id === userId);
    if (!row) throw new DataError("Turn on your public profile to share a global card", 400);
    let card: Card;
    if (request.kind === "player") {
      card = {
        kind: "player",
        username: row.username,
        country: countryName(row.country),
        rating: row.rating,
        provisional: row.provisional,
        played: row.played,
        won: row.won,
        drawn: row.drawn,
        lost: row.lost,
      };
    } else {
      // Your country's table when it has someone else in it, otherwise worldwide.
      const local = row.country ? rows.filter((r) => r.country === row.country) : [];
      card =
        local.length > 1
          ? { kind: "rank", username: row.username, rank: local.indexOf(row) + 1, of: local.length, scope: countryName(row.country), rating: row.rating }
          : { kind: "rank", username: row.username, rank: rows.indexOf(row) + 1, of: rows.length, scope: "Worldwide", rating: row.rating };
    }
    return save("create_global_share_for", { kind: request.kind, card });
  }

  // Group cards: reading the group as the caller proves they are in it.
  const group = request as Exclude<ShareRequest, { kind: "player" | "rank" }>;
  const data = await read.group(group.groupId, userId);
  const me = data?.players.find((p) => p.userId === userId && !p.removedAt);
  if (!data || !me) throw new DataError("Group not found", 404);
  let card: Card | null;
  let ref: string;
  let kind: string = group.kind;
  if (group.kind === "year") {
    // Stored as a season card for month "00", which the database's season rules already take:
    // the month is always over, and the player is the sharer's own. No database change needed.
    card = yearCard(data, group.year);
    kind = "season";
    ref = `${group.year}-00:${me.id}`;
  } else if (group.kind === "season") {
    card = seasonCard(data, group.season, group.playerId);
    ref = `${group.season}:${group.playerId}`;
  } else {
    card = group.kind === "result" ? resultCard(data, group.ref) : recapCard(data, group.ref);
    ref = group.ref;
  }
  if (!card) throw new DataError("There is nothing to share yet", 404);
  return save("create_share_for", { g: group.groupId, kind, ref, card });
}
