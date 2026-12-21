import type { GroupData, Player } from "./types";

/**
 * What someone is in a group. Guests have no account, so they never act in the app.
 * See PLAN.md, "Roles". The database enforces these (supabase/migrations); the app uses
 * them only to hide controls someone may not use.
 */
export type Level = "visitor" | "member" | "admin";

export type Action =
  | "view" // see the group and everything in it
  | "presence" // mark themselves present
  | "enterOwnResult" // enter a result for a match they played in
  | "leave"
  | "managePlayers" // add, rename, remove, restore, unlink, make admin
  | "invite" // see, share and reset the invite link; approve joins
  | "runSession" // start, change, skip and end sessions
  | "editAnyMatch" // enter, edit or delete any match
  | "settings" // rename the group, half length, win limit, join approval, banter badges
  | "deleteGroup";

export const ALLOWED: Record<Level, readonly Action[]> = {
  visitor: [],
  member: ["view", "presence", "enterOwnResult", "leave"],
  admin: ["view", "presence", "enterOwnResult", "leave", "managePlayers", "invite", "runSession", "editAnyMatch", "settings", "deleteGroup"],
};

/** The caller's own player in the group, if they have one that is not removed. */
export const playerOf = (data: GroupData, userId: string): Player | null =>
  data.players.find((p) => p.userId === userId && !p.removedAt) ?? null;

export function levelOf(data: GroupData, userId: string | null): Level {
  const me = userId ? playerOf(data, userId) : null;
  if (!me) return "visitor";
  return me.role === "admin" ? "admin" : "member";
}

export const can = (level: Level, action: Action) => ALLOWED[level].includes(action);
