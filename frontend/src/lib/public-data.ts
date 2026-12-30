// Reads that work signed out, made on the server for the public page and shared cards.
// Each is a database function that returns only what visitors may see
// (supabase/migrations/20261222090000_sharing.sql).
import { cache } from "react";
import type { PublicGroupData, PublicGroupSummary, SharedCard } from "./game/cards";
import type { ChainResult } from "./game/chain";
import type { GlobalData } from "./game/global";
import { publicClient, supabaseConfigured } from "./supabase";

const SHARE_CODE = /^[a-z0-9]{6,40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T | null> {
  if (!supabaseConfigured) return null;
  const { data, error } = await publicClient().rpc(fn, args);
  return error ? null : (data as T);
}

/** A shared card, or null when the code is unknown or the card was deleted. */
export const sharedCard = cache((code: string) => (SHARE_CODE.test(code) ? call<SharedCard>("share_card", { code }) : Promise.resolve(null)));

/** A public group, or null when it is not (or no longer) public. */
export const publicGroup = cache((id: string) => (UUID.test(id) ? call<PublicGroupData>("public_group", { g: id }) : Promise.resolve(null)));

export const publicGroups = cache(async () => (await call<PublicGroupSummary[]>("public_groups")) ?? []);

/** The global table's data, limited to players with a public profile. */
export const publicGlobal = cache(async () => (await call<GlobalData>("public_global_data")) ?? { players: [], matches: [] });

/** Won Chain Five games for the global table: only public players are named, anyone else's seat is "". */
export const publicChain = cache(async () => (await call<ChainResult[]>("public_chain_data")) ?? []);
