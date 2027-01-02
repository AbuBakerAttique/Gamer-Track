// The rules in the database, tested as real signed-in users against local Supabase
// (`supabase start`). Run: npm run test:db
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, describe, test } from "node:test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { DataError, gameData, type GameData } from "../src/lib/data";
import { flushPush } from "../src/lib/server/push";
import { flushOutbox, memoryOutbox, type Outgoing } from "../src/lib/outbox";
import { createShare, parseShareRequest, type ShareRequest } from "../src/lib/server/share";
import type { ResultCard } from "../src/lib/game/cards";
import { groupView, withFirstNames } from "../src/lib/game/views";
import type { GroupView } from "../src/lib/game/types";
import type { GlobalData } from "../src/lib/game/global";
import { BOARD as CHAIN_BOARD } from "../src/lib/game/chain";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const secret = process.env.SUPABASE_SECRET_KEY!;
assert.ok(url && publishable && secret, "needs frontend/.env.local and frontend/.env.test.local");

const admin = createClient(url, secret, { auth: { persistSession: false } });
const stamp = Date.now().toString(36);
const created: string[] = [];
let n = 0;

type User = { id: string; db: SupabaseClient; data: GameData; username: string };

async function user(name: string, withUsername = true): Promise<User> {
  const tag = `${name}${(n++).toString(36)}${stamp}`.slice(0, 20).toLowerCase();
  const email = `${tag}@example.test`;
  const password = `pw-${tag}`;
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.ifError(made.error);
  created.push(made.data.user!.id);
  const db = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  assert.ifError((await db.auth.signInWithPassword({ email, password })).error);
  const data = gameData(db);
  if (withUsername) await data.setUsername(tag);
  return { id: made.data.user!.id, db, data, username: tag };
}

after(async () => {
  for (const id of created) await admin.auth.admin.deleteUser(id);
});

async function view(u: User, g: string): Promise<GroupView> {
  const data = await u.data.group(g, u.id);
  assert.ok(data, "group not readable");
  const ids = data.players.flatMap((p) => (p.userId ? [p.userId] : []));
  return groupView(data, u.id, await u.data.profiles(ids), new Date().toISOString());
}

/** Expects the call to fail with this status (and message, if given). */
async function refused(promise: Promise<unknown>, status: number, message?: RegExp) {
  await assert.rejects(promise, (e: DataError) => {
    assert.equal(e.status, status, `${e.message} (${e.status})`);
    if (message) assert.match(e.message, message);
    return true;
  });
}

/** Shares a card the way the app does: through the server, with the user's access token. */
async function share(u: User | null, request: ShareRequest) {
  const token = u ? (await u.db.auth.getSession()).data.session!.access_token : "not-a-token";
  return createShare({ url, publishableKey: publishable, secretKey: secret }, token, request);
}

async function hostel() {
  const ali = await user("ali");
  const id = await ali.data.createGroup("Hostel 4B", ["Hamza", "Bilal", "Usman", "Saad", "Zain"]);
  const v = await view(ali, id);
  const pid = (name: string) => v.players.find((p) => p.name === name)!.id;
  return { ali, id, v, pid };
}

async function hamzaJoins(code: string, claim: string) {
  const hamza = await user("hamza");
  assert.deepEqual((await hamza.data.join(code, claim)).status, "joined");
  return hamza;
}

describe("reading", () => {
  test("signed out: no table is readable, only the invite preview", async () => {
    const { v } = await hostel();
    const anon = createClient(url, publishable, { auth: { persistSession: false } });
    for (const table of ["profiles", "groups", "players", "sessions", "matches", "join_requests"]) {
      const { data } = await anon.from(table).select("*").limit(1);
      assert.equal((data ?? []).length, 0, `${table} is readable signed out`);
    }
    assert.deepEqual(await gameData(anon).invitePreview(v.inviteCode!), { name: "Hostel 4B", members: 6, live: false });
    await refused(gameData(anon).createGroup("x", []), 403);
  });

  test("a signed-in stranger cannot read the group, its players or its matches", async () => {
    const { id } = await hostel();
    const stranger = await user("stranger");
    assert.equal(await stranger.data.group(id, stranger.id), null);
    assert.deepEqual((await stranger.db.from("players").select("*").eq("group_id", id)).data, []);
    assert.deepEqual(await stranger.data.myGroupIds(stranger.id), []);
  });

  test("nobody can write a table directly, only through the functions", async () => {
    const { ali, id } = await hostel();
    const { error } = await ali.db.from("matches").insert({ group_id: id, side_a: [], side_b: [], goals_a: 1, goals_b: 0, half_length: 4 });
    assert.ok(error, "direct insert was allowed");
    const upd = await ali.db.from("groups").update({ name: "hacked" }).eq("id", id);
    assert.ok(upd.error || (await view(ali, id)).name === "Hostel 4B");
  });

  test("members cannot read the invite code or join requests", async () => {
    const { v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const { error } = await hamza.db.from("groups").select("invite_code").eq("id", id);
    assert.ok(error, "invite_code column readable");
    await refused(hamza.data.resetInvite(id), 403);
    const hv = await view(hamza, id);
    assert.equal(hv.inviteCode, null);
    assert.equal(hv.role, "member");
  });
});

describe("accounts and groups", () => {
  test("usernames: format and uniqueness", async () => {
    const a = await user("a");
    const b = await user("b", false);
    await refused(b.data.setUsername("Al"), 400);
    await refused(b.data.setUsername(a.username), 409, /taken/);
    assert.equal(await b.data.myProfile(b.id), null);
    await refused(b.data.createGroup("x", []), 404, /username/);
  });

  test("the creator is admin under their username", async () => {
    const { ali, v } = await hostel();
    assert.equal(v.role, "admin");
    assert.equal(v.players[0].name, ali.username);
    assert.equal(v.players.length, 6);
    assert.ok(v.inviteCode && v.inviteCode.length >= 10);
  });

  test("a member is refused every admin action", async () => {
    const { ali, v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const matchId = await ali.data.saveMatch(id, null, { sideA: [v.me], sideB: [pid("Bilal")], goalsA: 1, goalsB: 0, halfLength: 4, clubA: "", clubB: "", penaltyWinner: null });
    const h = hamza.data;
    const row = (await ali.data.group(id, ali.id))!.group;
    const calls: [string, () => Promise<unknown>][] = [
      ["updateGroup", () => h.updateGroup({ ...row, name: "x" })],
      ["deleteGroup", () => h.deleteGroup(id)],
      ["addPlayer", () => h.addPlayer(id, "New")],
      ["renamePlayer", () => h.renamePlayer(pid("Bilal"), "B")],
      ["makeAdmin", () => h.makeAdmin(pid("Hamza"))],
      ["removePlayer", () => h.removePlayer(pid("Bilal"))],
      ["restorePlayer", () => h.restorePlayer(pid("Bilal"))],
      ["unlinkPlayer", () => h.unlinkPlayer(v.me)],
      ["edit match", () => h.saveMatch(id, matchId, { sideA: [v.me], sideB: [pid("Bilal")], goalsA: 0, goalsB: 0, halfLength: 4, clubA: "", clubB: "", penaltyWinner: null })],
      ["deleteMatch", () => h.deleteMatch(matchId)],
      ["setSession", () => h.setSession(id, "fair", 1, [v.me, pid("Bilal")])],
      ["skip", () => h.skip(id, [v.me])],
      ["endSession", () => h.endSession(id)],
      ["resetInvite", () => h.resetInvite(id)],
      ["setChainFive", () => h.setChainFive(id, true)],
    ];
    for (const [name, call] of calls) {
      await assert.rejects(call(), (e: DataError) => {
        assert.equal(e.status, 403, `${name}: ${e.message}`);
        return true;
      });
    }
  });

  test("a member enters a result only for a match they played in", async () => {
    const { v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const base = { goalsA: 1, goalsB: 0, halfLength: 4, clubA: "", clubB: "", penaltyWinner: null };
    await refused(hamza.data.saveMatch(id, null, { ...base, sideA: [pid("Bilal")], sideB: [pid("Usman")] }), 403);
    await hamza.data.saveMatch(id, null, { ...base, sideA: [pid("Hamza")], sideB: [v.me] });
  });

  test("when the only admin leaves, the longest-standing member with an account becomes admin", async () => {
    const { ali, v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    await ali.data.leaveGroup(id);
    const hv = await view(hamza, id);
    assert.equal(hv.role, "admin");
    assert.ok(hv.players.find((p) => p.id === v.me)!.guest);
    assert.equal(await ali.data.group(id, ali.id), null);
  });

  test("settings: half length default and win limit are checked and used", async () => {
    const { ali, v, id, pid } = await hostel();
    const row = (await ali.data.group(id, ali.id))!.group;
    await refused(ali.data.updateGroup({ ...row, defaultHalfLength: 7 }), 400);
    await ali.data.updateGroup({ ...row, defaultHalfLength: 6, winLimit: 2, name: "Hostel 4C" });
    await ali.data.saveMatch(id, null, { sideA: [v.me], sideB: [pid("Bilal")], goalsA: 3, goalsB: 0, halfLength: null as never, clubA: "", clubB: "", penaltyWinner: null });
    const after = await view(ali, id);
    assert.equal(after.name, "Hostel 4C");
    assert.equal(after.winLimit, 2);
    assert.equal(after.matches[0].halfLength, 6, "half length defaults to the group setting");
  });

  test("Chain Five is off for a new group until an admin turns it on", async () => {
    const { ali, id } = await hostel();
    assert.equal((await view(ali, id)).chainFive, false);
    await ali.data.setChainFive(id, true);
    assert.equal((await view(ali, id)).chainFive, true);
    await ali.data.setChainFive(id, false);
    assert.equal((await view(ali, id)).chainFive, false);
  });

  test("a level match can record its penalty score; the winner comes from it", async () => {
    const { ali, v, id, pid } = await hostel();
    const base = { sideA: [v.me], sideB: [pid("Bilal")], halfLength: 4, clubA: "", clubB: "", penaltyWinner: null };
    const m = await ali.data.saveMatch(id, null, { ...base, goalsA: 2, goalsB: 2, penaltiesA: 3, penaltiesB: 4 });
    const saved = () => ali.data.group(id, ali.id).then((d) => d!.matches.find((x) => x.id === m)!);
    assert.deepEqual([(await saved()).penaltyWinner, (await saved()).penaltiesA, (await saved()).penaltiesB], ["b", 3, 4]);
    await refused(ali.data.saveMatch(id, null, { ...base, goalsA: 1, goalsB: 1, penaltiesA: 5, penaltiesB: 5 }), 400, /winner/);
    await refused(ali.data.saveMatch(id, null, { ...base, goalsA: 2, goalsB: 1, penaltiesA: 5, penaltiesB: 4 }), 400, /level/);
    // Edited to a win: the shootout goes.
    await ali.data.saveMatch(id, m, { ...base, goalsA: 3, goalsB: 2 });
    assert.deepEqual([(await saved()).penaltyWinner, (await saved()).penaltiesA], [null, null]);
  });

  test("deleting an account keeps the player as a guest", async () => {
    const { ali, v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    await hamza.data.deleteAccount();
    const av = await view(ali, id);
    assert.ok(av.players.find((p) => p.name === "Hamza")!.guest);
  });
});

describe("invites", () => {
  test("claiming a guest moves their history to the account", async () => {
    const { ali, v, id, pid } = await hostel();
    await ali.data.saveMatch(id, null, { sideA: [v.me], sideB: [pid("Hamza")], goalsA: 3, goalsB: 1, halfLength: 4, clubA: "", clubB: "", penaltyWinner: null });
    const hamza = await user("hamza");
    const c = await hamza.data.claimable(v.inviteCode!);
    assert.deepEqual(c.guests.find((x) => x.name === "Hamza"), { id: pid("Hamza"), name: "Hamza", matches: 1 });
    await hamza.data.join(v.inviteCode!, pid("Hamza"));
    const hv = await view(hamza, id);
    assert.equal(hv.me, pid("Hamza"));
    assert.equal(hv.matches.length, 1);
    assert.deepEqual(await hamza.data.myGroupIds(hamza.id), [id]);
  });

  test("already a member: the link just opens the group", async () => {
    const { ali, v, id } = await hostel();
    assert.deepEqual(await ali.data.join(v.inviteCode!, null), { status: "member", groupId: id });
  });

  test("the first claim wins, and an admin can undo it", async () => {
    const { ali, v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const imposter = await user("imposter");
    await refused(imposter.data.join(v.inviteCode!, pid("Hamza")), 409);
    await ali.data.unlinkPlayer(pid("Hamza"));
    assert.equal(await hamza.data.group(id, hamza.id), null);
    assert.equal((await imposter.data.join(v.inviteCode!, pid("Hamza"))).status, "joined");
  });

  test("a removed player cannot rejoin by link until an admin adds them back", async () => {
    const { ali, v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    await ali.data.removePlayer(pid("Hamza"));
    assert.equal(await hamza.data.group(id, hamza.id), null);
    await refused(hamza.data.join(v.inviteCode!, null), 403, /removed/);
    await ali.data.restorePlayer(pid("Hamza"));
    assert.equal((await hamza.data.join(v.inviteCode!, null)).status, "member");
  });

  test("joining as a new player uses the username", async () => {
    const { v, id } = await hostel();
    const newbie = await user("newbie");
    await newbie.data.join(v.inviteCode!, null);
    const nv = await view(newbie, id);
    assert.equal(nv.players.find((p) => p.id === nv.me)!.name, newbie.username);
  });

  test("with join approval on, an admin approves the request", async () => {
    const { ali, v, id, pid } = await hostel();
    await ali.data.updateGroup({ ...(await ali.data.group(id, ali.id))!.group, joinApproval: true });
    const hamza = await user("hamza");
    assert.equal((await hamza.data.join(v.inviteCode!, pid("Hamza"))).status, "pending");
    assert.equal(await hamza.data.group(id, hamza.id), null);
    const av = await view(ali, id);
    assert.equal(av.joinRequests.length, 1);
    await ali.data.approve(av.joinRequests[0].id);
    assert.equal((await view(hamza, id)).me, pid("Hamza"));
  });

  test("resetting the link stops the old one working", async () => {
    const { ali, v, id } = await hostel();
    const fresh = await ali.data.resetInvite(id);
    assert.notEqual(fresh, v.inviteCode);
    await refused(ali.data.invitePreview(v.inviteCode!), 404, /no longer works/);
    assert.equal((await ali.data.invitePreview(fresh)).name, "Hostel 4B");
  });
});

describe("matches", () => {
  test("rejects a removed player, a player on both sides, bad sizes, goals and half lengths", async () => {
    const { ali, v, id, pid } = await hostel();
    await ali.data.removePlayer(pid("Saad"));
    const m = { goalsA: 1, goalsB: 0, halfLength: 4, clubA: "", clubB: "", penaltyWinner: null as "a" | "b" | null };
    const bad: [Parameters<GameData["saveMatch"]>[2], RegExp][] = [
      [{ ...m, sideA: [v.me], sideB: [pid("Saad")] }, /removed/],
      [{ ...m, sideA: [v.me], sideB: [v.me] }, /once/],
      [{ ...m, sideA: [v.me, pid("Bilal")], sideB: [pid("Usman")] }, /1v1 or 2v2/],
      [{ ...m, sideA: [v.me], sideB: [pid("Bilal")], goalsA: -1 }, /Goals/],
      [{ ...m, sideA: [v.me], sideB: [pid("Bilal")], halfLength: 7 }, /Half length/],
      [{ ...m, sideA: [v.me], sideB: [pid("Bilal")], penaltyWinner: "a" }, /level/],
      [{ ...m, sideA: [v.me], sideB: [crypto.randomUUID()] }, /Unknown/],
    ];
    for (const [body, message] of bad) await refused(ali.data.saveMatch(id, null, body), 400, message);
  });

  test("5-2 with 4 minute halves gives 35 and 0 (5 a goal, 10 for a win, -10 for a loss), Goal Points 8 and 2; edit and delete recalculate", async () => {
    const { ali, v, id, pid } = await hostel();
    const m = { sideA: [v.me], sideB: [pid("Hamza")], halfLength: 4, clubA: "Arsenal", clubB: "", penaltyWinner: null };
    const matchId = await ali.data.saveMatch(id, null, { ...m, goalsA: 5, goalsB: 2 });
    let av = await view(ali, id);
    const row = (x: GroupView, p: string) => x.tables.season["1v1"].unranked.find((r) => r.playerId === p)!;
    assert.equal(row(av, v.me).rating, 35);
    assert.equal(row(av, pid("Hamza")).rating, 0);
    assert.equal(row(av, v.me).goalPoints, 8);
    assert.equal(row(av, pid("Hamza")).goalPoints, 2);
    assert.equal(av.matches[0].clubA, "Arsenal");

    await ali.data.saveMatch(id, matchId, { ...m, goalsA: 1, goalsB: 2 });
    av = await view(ali, id);
    assert.equal(row(av, v.me).rating, -5);
    assert.equal(row(av, pid("Hamza")).goalPoints, 5);

    await ali.data.deleteMatch(matchId);
    av = await view(ali, id);
    assert.equal(row(av, v.me).played, 0);
    assert.equal(av.matches.length, 0);
  });

  test("a result sent with the phone's id is saved once, one send after another or at once (#19, #46)", async () => {
    const { ali, v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const m = { sideA: [v.me], sideB: [pid("Hamza")], goalsA: 1, goalsB: 1, halfLength: 4, clubA: "", clubB: "", penaltyWinner: "a" as const, penaltiesA: 4, penaltiesB: 3 };
    const count = async () => (await ali.data.group(id, ali.id))!.matches.length;
    const now = () => new Date().toISOString();

    const again = crypto.randomUUID();
    const first = await ali.data.saveMatchOnce(id, m, again, now());
    assert.equal(await ali.data.saveMatchOnce(id, m, again, now()), first);
    const atOnce = crypto.randomUUID();
    const [x, y] = await Promise.all([ali.data.saveMatchOnce(id, m, atOnce, now()), ali.data.saveMatchOnce(id, m, atOnce, now())]);
    assert.equal(x, y);
    assert.equal(await count(), 2);
    // Every rule of save_match still applies, the shootout score included.
    const saved = (await ali.data.group(id, ali.id))!.matches.find((r) => r.id === first)!;
    assert.deepEqual([saved.penaltyWinner, saved.penaltiesA, saved.penaltiesB], ["a", 4, 3]);
    await refused(ali.data.saveMatchOnce(id, { ...m, sideB: [v.me] }, crypto.randomUUID(), now()), 400, /once/);

    // Someone else sending a saved result's id is refused, not handed that match.
    await refused(hamza.data.saveMatchOnce(id, { ...m, sideA: [pid("Hamza")], sideB: [v.me] }, again, now()), 409, /already saved/);
    assert.equal(await count(), 2);
  });

  test("a result sent late is dated when it was played, within 12 hours, and joins that night (#46)", async () => {
    const { ali, v, id, pid } = await hostel();
    const m = { sideA: [v.me], sideB: [pid("Hamza")], goalsA: 2, goalsB: 0, halfLength: 4, clubA: "", clubB: "", penaltyWinner: null, penaltiesA: null, penaltiesB: null };
    const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
    // A night that started 3 hours ago and has just ended.
    await ali.data.setSession(id, "winner", 1, [v.me, pid("Hamza"), pid("Bilal")]);
    const night = (await ali.data.group(id, ali.id))!.sessions.at(-1)!;
    assert.ifError((await admin.from("sessions").update({ started_at: ago(3) }).eq("id", night.id)).error);
    await ali.data.endSession(id);

    const played = ago(1);
    const late = await ali.data.saveMatchOnce(id, m, crypto.randomUUID(), played);
    const tooOld = await ali.data.saveMatchOnce(id, m, crypto.randomUUID(), ago(20));
    const future = await ali.data.saveMatchOnce(id, m, crypto.randomUUID(), new Date(Date.now() + 3600_000).toISOString());
    const rows = (await ali.data.group(id, ali.id))!.matches;
    const of = (matchId: string) => rows.find((r) => r.id === matchId)!;
    assert.equal(Date.parse(of(late).playedAt), Date.parse(played));
    assert.equal(of(late).sessionId, night.id);
    // Older than 12 hours, or in the future: dated now, and no night was on.
    for (const r of [of(tooOld), of(future)]) {
      assert.ok(Math.abs(Date.parse(r.playedAt) - Date.now()) < 60_000, r.playedAt);
      assert.equal(r.sessionId, null);
    }
  });

  test("the outbox: a result sent twice (the first answer was lost) is saved once; a refused one is kept with its reason (#46)", async () => {
    const { ali, v, id, pid } = await hostel();
    const m = { sideA: [v.me], sideB: [pid("Hamza")], goalsA: 3, goalsB: 0, halfLength: 4, clubA: "", clubB: "", penaltyWinner: null, penaltiesA: null, penaltiesB: null };
    const count = async () => (await ali.data.group(id, ali.id))!.matches.length;
    const at = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
    const store = memoryOutbox();
    const item: Outgoing = { kind: "match", id: crypto.randomUUID(), userId: ali.id, groupId: id, createdAt: at(30), label: "3-0", match: m };

    await store.put(item);
    assert.deepEqual(await flushOutbox(store, ali.data, ali.id, id), { sent: 1, refused: 0 });
    // The phone never heard back, so the same result is in the outbox and sent again.
    await store.put(item);
    assert.deepEqual(await flushOutbox(store, ali.data, ali.id, id), { sent: 1, refused: 0 });
    assert.equal(await count(), 1);
    assert.deepEqual(await store.all(), []);

    // A result the rules refuse is kept, marked with the reason, and the next one still goes.
    const bad: Outgoing = { ...item, id: crypto.randomUUID(), createdAt: at(20), match: { ...m, sideB: [v.me] } };
    const good: Outgoing = { ...item, id: crypto.randomUUID(), createdAt: at(10) };
    await store.put(good);
    await store.put(bad);
    assert.deepEqual(await flushOutbox(store, ali.data, ali.id, id), { sent: 1, refused: 1 });
    const left = await store.all();
    assert.equal(left.length, 1);
    assert.equal(left[0].id, bad.id);
    assert.match(left[0].refused!, /once/);
    assert.equal(await count(), 2);
    // Already refused: not sent again.
    assert.deepEqual(await flushOutbox(store, ali.data, ali.id, id), { sent: 0, refused: 0 });
  });
});

describe("sessions", () => {
  test("start, suggest, save, skip, end; only one session at a time; round robin is 1v1", async () => {
    const { ali, id, pid, v } = await hostel();
    const present = [v.me, pid("Hamza"), pid("Bilal"), pid("Usman"), pid("Saad")];
    await refused(ali.data.setSession(id, "round_robin", 2, present), 400);
    await ali.data.setSession(id, "winner", 1, present);
    let av = await view(ali, id);
    const first = av.suggestion!;
    assert.deepEqual([...first.sideA, ...first.sideB], present.slice(0, 2));
    await ali.data.saveMatch(id, null, { sideA: first.sideA, sideB: first.sideB, goalsA: 3, goalsB: 1, halfLength: 4, clubA: "", clubB: "", penaltyWinner: null });
    av = await view(ali, id);
    assert.equal(av.matches[0].sessionId, av.session!.id);
    assert.deepEqual(av.suggestion!.sideA, first.sideA, "winner stays on");

    await ali.data.skip(id, av.suggestion!.sideB);
    const skipped = av.suggestion!.sideB[0];
    av = await view(ali, id);
    assert.ok(!av.suggestion!.sideB.includes(skipped));
    await ali.data.saveMatch(id, null, { sideA: av.suggestion!.sideA, sideB: av.suggestion!.sideB, goalsA: 0, goalsB: 2, halfLength: 4, clubA: "", clubB: "", penaltyWinner: null });
    av = await view(ali, id);
    assert.deepEqual(av.session!.skipped, [], "saving a match clears the skip");

    await ali.data.setSession(id, "random", 2, present);
    av = await view(ali, id);
    assert.equal(av.session!.mode, "random");
    const drawn = [...av.suggestion!.sideA, ...av.suggestion!.sideB];
    assert.equal(new Set(drawn).size, 4, "random 2v2: four different players");
    assert.ok(drawn.every((p) => present.includes(p)), "random draws only players who are here");

    await ali.data.setSession(id, "fair", 2, present);
    av = await view(ali, id);
    assert.equal(av.session!.mode, "fair");
    assert.equal((await ali.data.group(id, ali.id))!.sessions.length, 1, "the running session changed, no second one");

    await ali.data.endSession(id);
    av = await view(ali, id);
    assert.equal(av.session, null);
    assert.equal(av.lastSession!.matches.length, 2);
  });

  test("members mark themselves present; a mid-session arrival joins the back", async () => {
    const { ali, v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    await ali.data.setSession(id, "winner", 1, [v.me, pid("Bilal"), pid("Usman")]);
    await ali.data.saveMatch(id, null, { sideA: [v.me], sideB: [pid("Bilal")], goalsA: 1, goalsB: 0, halfLength: 4, clubA: "", clubB: "", penaltyWinner: null });
    await hamza.data.setPresence(id, true);
    let hv = await view(hamza, id);
    assert.equal(hv.session!.arrivals[pid("Hamza")], 1);
    assert.deepEqual(hv.waiting.map((w) => w.playerId), [pid("Bilal"), pid("Hamza")]);
    await hamza.data.setPresence(id, false);
    hv = await view(hamza, id);
    assert.ok(!hv.session!.present.includes(pid("Hamza")));
  });
});

describe("live updates", () => {
  test("a saved result reaches another member's open screen within a second or so", async () => {
    const { ali, v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const save = (goalsA: number) =>
      ali.data.saveMatch(id, null, { sideA: [v.me], sideB: [pid("Hamza")], goalsA, goalsB: 0, halfLength: 4, clubA: "", clubB: "", penaltyWinner: null });

    // Every change signal that reaches Hamza's open screen, in order.
    let waiting: (() => void) | null = null;
    const nextSignal = (ms: number) =>
      new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => ((waiting = null), resolve(false)), ms);
        waiting = () => (clearTimeout(timer), (waiting = null), resolve(true));
      });
    const channel = hamza.db.channel(`group:${id}`, { config: { private: true } }).on("broadcast", { event: "changed" }, () => waiting?.());

    // The channel is always closed, otherwise the open connection keeps the process running.
    try {
      // Realtime can still be starting (as in CI right after `supabase start`): allow 20 s to
      // connect, and warm up until a first signal gets through.
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("realtime did not connect within 20 seconds")), 20_000);
        channel.subscribe((status) => status === "SUBSCRIBED" && (clearTimeout(timer), resolve()));
      });
      let warm = false;
      for (let i = 0; i < 10 && !warm; i++) {
        const signal = nextSignal(3000);
        await save(1);
        warm = await signal;
      }
      assert.ok(warm, "no change signal within 30 seconds of saving");

      // The real check: once connected, a saved result arrives within 2 seconds.
      const signal = nextSignal(2000);
      await save(2);
      assert.ok(await signal, "a saved result took more than 2 seconds to arrive");
    } finally {
      await hamza.db.removeAllChannels();
    }
  });
});

describe("live updates are private", () => {
  /** Listens on a group's channel and counts the change signals that arrive. */
  async function listen(db: SupabaseClient, topic: string, isPrivate: boolean) {
    let signals = 0;
    const channel = db.channel(topic, { config: { private: isPrivate } }).on("broadcast", { event: "changed" }, () => signals++);
    const status = await new Promise<string>((resolve) => {
      const timer = setTimeout(() => resolve("TIMED_OUT"), 10_000);
      channel.subscribe((s) => s !== "CLOSED" && (clearTimeout(timer), resolve(s)));
    });
    return { channel, status, signals: () => signals };
  }

  test("strangers and visitors receive nothing, on the private or a public channel, and nobody can send", async () => {
    const { ali, v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const stranger = await user("rs");
    const visitorDb = createClient(url, publishable, { auth: { persistSession: false } });
    const topic = `group:${id}`;

    const member = await listen(hamza.db, topic, true);
    const others = await Promise.all([
      listen(stranger.db, topic, true),
      listen(stranger.db, `${topic}`, false),
      listen(visitorDb, topic, true),
      listen(visitorDb, topic, false),
    ]);
    try {
      assert.equal(member.status, "SUBSCRIBED");
      // Saves until the member has seen a signal (realtime may still be warming up).
      for (let i = 0; i < 10 && member.signals() === 0; i++) {
        await ali.data.saveMatch(id, null, { sideA: [v.me], sideB: [pid("Hamza")], goalsA: 1, goalsB: 0, halfLength: 4, clubA: "", clubB: "", penaltyWinner: null });
        await new Promise((r) => setTimeout(r, 3000));
      }
      assert.ok(member.signals() > 0, "the member got no signal");
      for (const o of others) assert.equal(o.signals(), 0, `an outsider received a signal (status: ${o.status})`);
      // An outsider is not let into the private channel at all.
      assert.notEqual(others[0].status, "SUBSCRIBED", "a stranger joined the group's private channel");
      assert.notEqual(others[2].status, "SUBSCRIBED", "a visitor joined the group's private channel");

      // A stranger, and even a member, cannot send a fake signal: `send` only says the message
      // left the client, so check that nothing reaches the other members.
      const admin = await listen(ali.db, topic, true);
      assert.equal(admin.status, "SUBSCRIBED");
      const seen = [member.signals(), admin.signals()];
      await others[0].channel.send({ type: "broadcast", event: "changed", payload: {} });
      await member.channel.send({ type: "broadcast", event: "changed", payload: {} });
      await new Promise((r) => setTimeout(r, 3000));
      assert.deepEqual([member.signals(), admin.signals()], seen, "a fake signal reached a member");
    } finally {
      await Promise.all([ali.db, hamza.db, stranger.db, visitorDb].map((db) => db.removeAllChannels()));
    }
  });
});

describe("public page", () => {
  const visitor = () => gameData(createClient(url, publishable, { auth: { persistSession: false } }));
  const result = { halfLength: 4, clubA: "Arsenal", clubB: "Chelsea", penaltyWinner: null };

  test("public only while every member with an account agrees; visitors see usernames and numbered guests", async () => {
    const { ali, v, id, pid } = await hostel();
    await ali.data.saveMatch(id, null, { ...result, sideA: [v.me], sideB: [pid("Hamza")], goalsA: 2, goalsB: 1 });
    await ali.data.saveMatch(id, null, { ...result, sideA: [pid("Bilal")], sideB: [pid("Usman")], goalsA: 0, goalsB: 0 });
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));

    await refused(visitor().publicGroup(id), 404);
    await refused(hamza.data.setPublicPage(id, true), 403);
    await refused(hamza.data.agreePublicPage(id, true), 400, /No admin has asked/);

    await ali.data.setPublicPage(id, true);
    await refused(visitor().publicGroup(id), 404, /not public/);
    assert.ok(!(await visitor().publicGroups()).some((g) => g.id === id), "listed before everyone agreed");
    let hv = await view(hamza, id);
    assert.deepEqual(hv.publicPage.waiting.map((w) => w.playerId), [pid("Hamza")]);
    assert.equal(hv.publicPage.live, false);

    await hamza.data.agreePublicPage(id, true);
    const pub = await visitor().publicGroup(id);
    assert.deepEqual(
      pub.players.map((p) => [p.username, p.guest, p.removed]),
      [
        [ali.username, null, false],
        [hamza.username, null, false],
        [null, 1, false],
        [null, 2, false],
        [null, 3, false],
        [null, 4, false],
      ],
    );
    const text = JSON.stringify(pub);
    for (const secret of ["Bilal", "Usman", "Saad", "Zain", "Hamza", "Arsenal", "Chelsea", "@example"]) {
      assert.ok(!text.includes(secret), `public page leaks ${secret}`);
    }
    assert.deepEqual(Object.keys(pub.matches[0]).sort(), ["goalsA", "goalsB", "halfLength", "id", "penaltyWinner", "playedAt", "sideA", "sideB"]);
    assert.equal(pub.matches.length, 2);
    const listed = (await visitor().publicGroups()).find((g) => g.id === id);
    assert.deepEqual(listed, { id, name: "Hostel 4B", members: 6, matches: 2 });
    hv = await view(hamza, id);
    assert.equal(hv.publicPage.live, true);

    // A newcomer has not agreed, so the page hides until they do.
    const usman = await user("usman");
    await usman.data.join(v.inviteCode!, pid("Usman"));
    await refused(visitor().publicGroup(id), 404);
    await usman.data.agreePublicPage(id, true);
    await visitor().publicGroup(id);

    // Anyone can withdraw, which hides it again.
    await hamza.data.agreePublicPage(id, false);
    await refused(visitor().publicGroup(id), 404);
    await hamza.data.agreePublicPage(id, true);
    await visitor().publicGroup(id);

    // Switching it off clears every agreement.
    await ali.data.setPublicPage(id, false);
    await refused(visitor().publicGroup(id), 404);
    await ali.data.setPublicPage(id, true);
    hv = await view(hamza, id);
    assert.deepEqual(hv.publicPage.waiting.map((w) => w.playerId).sort(), [pid("Hamza"), pid("Usman")].sort());
  });

  test("an agreement stays with the account: a claimed-again player must agree afresh", async () => {
    const { ali, v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    await ali.data.setPublicPage(id, true);
    await hamza.data.agreePublicPage(id, true);
    await visitor().publicGroup(id);
    await ali.data.unlinkPlayer(pid("Hamza"));
    const other = await user("other");
    await other.data.join(v.inviteCode!, pid("Hamza"));
    await refused(visitor().publicGroup(id), 404);
    assert.equal((await view(other, id)).publicPage.agreed, false);
  });

  test("a removed member's name is hidden, and removal does not block the page", async () => {
    const { ali, v, id, pid } = await hostel();
    await hamzaJoins(v.inviteCode!, pid("Hamza"));
    await ali.data.setPublicPage(id, true);
    await ali.data.removePlayer(pid("Hamza"));
    const pub = await visitor().publicGroup(id);
    assert.deepEqual(pub.players.find((p) => p.id === pid("Hamza")), { id: pid("Hamza"), username: null, guest: null, removed: true });
  });
});

describe("cards", () => {
  const visitor = () => gameData(createClient(url, publishable, { auth: { persistSession: false } }));
  const result = { halfLength: 4, clubA: "", clubB: "", penaltyWinner: null };
  const lastMonth = () => {
    const d = new Date();
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 15)).toISOString().slice(0, 7);
  };

  test("a member shares a result; the server builds the card from the real match; anyone with the link sees it", async () => {
    const { ali, v, id, pid } = await hostel();
    const matchId = await ali.data.saveMatch(id, null, { ...result, sideA: [v.me], sideB: [pid("Hamza")], goalsA: 3, goalsB: 1 });
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const code = await share(hamza, { kind: "result", groupId: id, ref: matchId });
    assert.match(code, /^[a-z0-9]{12}$/);

    const seen = await visitor().sharedCard(code);
    const card = seen.card as ResultCard;
    assert.deepEqual([card.kind, card.goalsA, card.goalsB], ["result", 3, 1]);
    assert.deepEqual([card.sideA.map((p) => p.name), card.sideB.map((p) => p.name)], [[ali.username], ["Hamza"]]);
    assert.equal(seen.groupName, "Hostel 4B");
    assert.equal(seen.groupId, id);
    assert.equal(seen.publicPage, false);
    const { data } = await createClient(url, publishable, { auth: { persistSession: false } }).from("shares").select("*");
    assert.equal((data ?? []).length, 0, "shares table readable signed out");

    // Sharing again keeps the link and shows the corrected result.
    await ali.data.saveMatch(id, matchId, { ...result, sideA: [v.me], sideB: [pid("Hamza")], goalsA: 4, goalsB: 1 });
    assert.equal(await share(hamza, { kind: "result", groupId: id, ref: matchId }), code);
    assert.equal(((await visitor().sharedCard(code)).card as ResultCard).goalsA, 4);

    // A deleted match takes its card with it.
    await ali.data.deleteMatch(matchId);
    await refused(visitor().sharedCard(code), 404, /no longer exists/);
  });

  test("phones cannot save card content: create_share and the server-only functions are refused", async () => {
    const { ali, v, id, pid } = await hostel();
    const matchId = await ali.data.saveMatch(id, null, { ...result, sideA: [v.me], sideB: [pid("Hamza")], goalsA: 1, goalsB: 0 });
    const fake = { kind: "result", goalsA: 99, goalsB: 0 };
    for (const [fn, args] of [
      ["create_share", { g: id, kind: "result", ref: matchId, card: fake }],
      ["create_global_share", { kind: "player", card: fake }],
      ["create_share_for", { uid: ali.id, g: id, kind: "result", ref: matchId, card: fake }],
      ["create_global_share_for", { uid: ali.id, kind: "player", card: fake }],
      ["gn_act_as", { uid: ali.id }],
    ] as const) {
      const { error } = await ali.db.rpc(fn, args);
      assert.ok(error, `${fn} is callable from a phone`);
    }
    const { data } = await admin.from("shares").select("id").eq("group_id", id);
    assert.equal((data ?? []).length, 0, "a phone saved a card");
  });

  test("only members share, only their own group's matches, nights and finished seasons", async () => {
    const { ali, v, id, pid } = await hostel();
    const other = await hostel();
    const matchId = await ali.data.saveMatch(id, null, { ...result, sideA: [v.me], sideB: [pid("Hamza")], goalsA: 1, goalsB: 0 });
    const stranger = await user("stranger");
    await refused(share(stranger, { kind: "result", groupId: id, ref: matchId }), 404);
    await refused(share(null, { kind: "result", groupId: id, ref: matchId }), 401);
    await refused(share(other.ali, { kind: "result", groupId: other.id, ref: matchId }), 404);
    assert.throws(() => parseShareRequest({ kind: "result", groupId: id, ref: "not-a-uuid" }), /Unknown card/);
    assert.throws(() => parseShareRequest({ kind: "bogus", groupId: id, ref: matchId }), /Unknown card/);
    assert.throws(() => parseShareRequest({ kind: "season", groupId: id, season: "2026-1", playerId: v.me }), /Unknown card/);

    // A season card is ready once its month is over.
    const thisMonth = new Date().toISOString().slice(0, 7);
    await refused(share(ali, { kind: "season", groupId: id, season: thisMonth, playerId: v.me }), 400, /month is over/);
    const old = await ali.data.saveMatch(id, null, { ...result, sideA: [v.me], sideB: [pid("Bilal")], goalsA: 2, goalsB: 0 });
    await admin.from("matches").update({ played_at: `${lastMonth()}-15T20:00:00Z` }).eq("id", old);
    assert.match(await share(ali, { kind: "season", groupId: id, season: lastMonth(), playerId: v.me }), /^[a-z0-9]{12}$/);

    await ali.data.setSession(id, "winner", 1, [v.me, pid("Hamza")]);
    const sessionId = (await view(ali, id)).session!.id;
    await ali.data.saveMatch(id, null, { ...result, sideA: [v.me], sideB: [pid("Hamza")], goalsA: 1, goalsB: 1 });
    assert.match(await share(ali, { kind: "recap", groupId: id, ref: sessionId }), /^[a-z0-9]{12}$/);
    await refused(share(other.ali, { kind: "recap", groupId: other.id, ref: sessionId }), 404);
  });

  test("a card from a public group links to its public page", async () => {
    const { ali, v, id, pid } = await hostel();
    const matchId = await ali.data.saveMatch(id, null, { ...result, sideA: [v.me], sideB: [pid("Hamza")], goalsA: 1, goalsB: 0 });
    await ali.data.setPublicPage(id, true);
    const code = await share(ali, { kind: "result", groupId: id, ref: matchId });
    assert.equal((await visitor().sharedCard(code)).publicPage, true);
  });
});

describe("confirmation and disputes", () => {
  const r = { halfLength: 4, clubA: "", clubB: "", penaltyWinner: null };

  test("an opponent confirms; the entrant, teammates and strangers cannot", async () => {
    const { ali, v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const bilal = await user("bilal");
    await bilal.data.join(v.inviteCode!, pid("Bilal"));
    const m = await ali.data.saveMatch(id, null, { ...r, sideA: [v.me], sideB: [pid("Hamza")], goalsA: 2, goalsB: 1 });
    assert.deepEqual((await view(hamza, id)).toConfirm, [m]);
    assert.deepEqual((await view(ali, id)).toConfirm, []);
    await refused(ali.data.confirmMatch(m), 403, /opponent/);
    await refused(bilal.data.confirmMatch(m), 403, /player in this match/);
    await hamza.data.confirmMatch(m);
    const row = (await hamza.data.group(id, hamza.id))!.matches[0];
    assert.ok(row.confirmedAt);
    assert.deepEqual((await view(hamza, id)).toConfirm, []);
  });

  test("a match can only be disputed for 7 days", async () => {
    const { ali, v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const m = await ali.data.saveMatch(id, null, { ...r, sideA: [v.me], sideB: [pid("Hamza")], goalsA: 4, goalsB: 1 });
    const daysAgo = (d: number) => new Date(Date.now() - d * 24 * 60 * 60 * 1000).toISOString();
    await admin.from("matches").update({ played_at: daysAgo(8) }).eq("id", m);
    await refused(hamza.data.disputeMatch(m, 2, 1, ""), 400, /7 days/);
    await admin.from("matches").update({ played_at: daysAgo(6) }).eq("id", m);
    await hamza.data.disputeMatch(m, 2, 1, "");
  });

  test("a dispute takes the match out of the ratings; an admin settles it three ways", async () => {
    const { ali, v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const rating = async (u: User) => (await view(u, id)).tables.season["1v1"].unranked.find((x) => x.playerId === v.me)?.rating ?? 0;
    const m = await ali.data.saveMatch(id, null, { ...r, sideA: [v.me], sideB: [pid("Hamza")], goalsA: 4, goalsB: 1 });
    assert.ok((await rating(ali)) > 0);

    await refused(hamza.data.disputeMatch(m, 100, 1, ""), 400);
    await hamza.data.disputeMatch(m, 2, 1, "It was 2-1");
    await refused(hamza.data.disputeMatch(m, 2, 1, ""), 400, /already/);
    await refused(hamza.data.confirmMatch(m), 400, /disputed/);
    assert.equal(await rating(ali), 0, "disputed match left out");
    assert.deepEqual((await view(ali, id)).disputed, [m]);
    await refused(hamza.data.settleDispute(m, "disputed"), 403);

    await ali.data.settleDispute(m, "disputed");
    let row = (await ali.data.group(id, ali.id))!.matches[0];
    assert.deepEqual([row.goalsA, row.goalsB, !!row.confirmedAt, row.disputedAt], [2, 1, true, null]);
    assert.ok((await rating(ali)) > 0);

    await hamza.data.disputeMatch(m, 0, 0, "");
    await ali.data.settleDispute(m, "keep");
    row = (await ali.data.group(id, ali.id))!.matches[0];
    assert.deepEqual([row.goalsA, row.goalsB], [2, 1]);

    await hamza.data.disputeMatch(m, 0, 0, "");
    await ali.data.settleDispute(m, "other", 3, 3);
    row = (await ali.data.group(id, ali.id))!.matches[0];
    assert.deepEqual([row.goalsA, row.goalsB], [3, 3]);

    // An admin edit of the score settles a dispute too (PLAN.md flow 4).
    await hamza.data.disputeMatch(m, 0, 1, "");
    await ali.data.saveMatch(id, m, { ...r, sideA: [v.me], sideB: [pid("Hamza")], goalsA: 0, goalsB: 1 });
    row = (await ali.data.group(id, ali.id))!.matches[0];
    assert.deepEqual([row.goalsA, row.goalsB, row.disputedAt, !!row.confirmedAt], [0, 1, null, true]);
  });
});

describe("merging players", () => {
  const r = { halfLength: 4, clubA: "", clubB: "", penaltyWinner: null };

  test("a guest merges into another player; accounts never; refused when they shared a match", async () => {
    const { ali, v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    await ali.data.addPlayer(id, "Bilal 2");
    const twin = (await view(ali, id)).players.find((p) => p.name === "Bilal 2")!.id;
    await ali.data.saveMatch(id, null, { ...r, sideA: [twin], sideB: [pid("Usman")], goalsA: 1, goalsB: 0 });
    await ali.data.saveMatch(id, null, { ...r, sideA: [pid("Bilal")], sideB: [pid("Saad")], goalsA: 2, goalsB: 0 });

    await refused(hamza.data.mergePlayers(twin, pid("Bilal")), 403);
    await refused(ali.data.mergePlayers(pid("Hamza"), pid("Bilal")), 400, /Only a guest/);
    await refused(ali.data.mergePlayers(twin, twin), 400);
    await refused(ali.data.mergePlayers(pid("Usman"), twin), 400, /same match 1 time/);

    await ali.data.mergePlayers(twin, pid("Bilal"));
    const av = await view(ali, id);
    assert.ok(!av.players.some((p) => p.id === twin));
    assert.equal(av.players.find((p) => p.id === pid("Bilal"))!.matches, 2);
    // A guest merged into an account holder brings their history to the account.
    await ali.data.mergePlayers(pid("Zain"), pid("Hamza"));
    assert.ok(!(await view(hamza, id)).players.some((p) => p.name === "Zain"));
  });
});

describe("ready to play", () => {
  test("ready for 3 hours or until switched off; others see it and get a suggestion", async () => {
    const { ali, v, id, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const visitor = gameData(createClient(url, publishable, { auth: { persistSession: false } }));
    await refused(visitor.setReady(id, true), 403);
    await ali.data.setReady(id, true);
    let hv = await view(hamza, id);
    assert.deepEqual(hv.ready.map((x) => x.playerId), [v.me]);
    const hours = (Date.parse(hv.ready[0].until) - Date.now()) / 3_600_000;
    assert.ok(hours > 2.9 && hours <= 3, `${hours} hours`);
    assert.equal(hv.readySuggestion, null, "not ready yourself");
    await hamza.data.setReady(id, true);
    hv = await view(hamza, id);
    assert.equal(hv.readySuggestion!.playerId, v.me);
    await ali.data.setReady(id, false);
    assert.deepEqual((await view(hamza, id)).ready.map((x) => x.playerId), [pid("Hamza")]);
  });
});

describe("global", () => {
  async function globalUser(name: string, psn: string, country = "PK") {
    const u = await user(name);
    await u.data.confirmAdult();
    await u.data.setGlobalProfile(true, country, psn);
    return u;
  }

  test("18 and over before going public, PSN ID optional; private details never readable", async () => {
    const kid = await user("kid");
    await refused(kid.data.setGlobalProfile(true, "PK", "KidGamer"), 403, /18/);
    await kid.data.setGlobalProfile(false, "pk", "");
    assert.deepEqual(await kid.data.myGlobal(), { publicProfile: false, country: "PK", psnId: "", adult: false });
    await kid.data.confirmAdult();
    await refused(kid.data.setGlobalProfile(true, "PK", "1bad id"), 400, /PSN/);
    // A public profile without a PSN ID is allowed, and so is a challenge (owner, 24 December 2026).
    await kid.data.setGlobalProfile(true, "PK", "");
    const kidFoe = await globalUser("kidfoe", "");
    const sent = await kid.data.sendChallenge(kidFoe.username, 4);
    await kidFoe.data.respondChallenge(sent, true);
    // Accepted: neither has a PSN ID, so none is shown.
    assert.ok(!(await kid.data.myChallenges()).find((x) => x.id === sent)!.psnId, "no PSN ID to show");
    await kid.data.setGlobalProfile(true, "PK", "KidGamer");
    for (const table of ["private_profiles", "challenges", "blocks", "reports"]) {
      const { data } = await kid.db.from(table).select("*");
      assert.equal((data ?? []).length, 0, `${table} readable`);
    }
    const g = await kid.data.globalData();
    assert.deepEqual(g.players.find((p) => p.username === kid.username), { id: kid.id, username: kid.username, country: "PK" });
    assert.ok(!JSON.stringify(g).includes("KidGamer"), "PSN ID leaks in global data");
  });

  test("challenges do not get stuck: unanswered ones expire, an unanswered score counts", async () => {
    const a = await globalUser("sa", "PsnSa");
    const b = await globalUser("sb", "PsnSb");
    const daysAgo = (d: number) => new Date(Date.now() - d * 24 * 60 * 60 * 1000).toISOString();
    const status = async (c: string) => (await a.data.myChallenges()).find((x) => x.id === c)!;
    const tidy = async () => assert.ifError((await admin.rpc("gn_tidy_challenges")).error);
    assert.ok((await a.db.rpc("gn_tidy_challenges")).error, "players cannot run the tidy-up");

    // Never answered: open for 7 days, then it expires and a new one can be sent.
    const first = await a.data.sendChallenge(b.username, 4);
    assert.ok((await status(first)).deadline);
    await admin.from("challenges").update({ created_at: daysAgo(6) }).eq("id", first);
    await tidy();
    assert.equal((await status(first)).status, "pending");
    await admin.from("challenges").update({ created_at: daysAgo(8) }).eq("id", first);
    assert.equal((await status(first)).status, "expired", "my_challenges tidies first");
    assert.equal((await status(first)).deadline, null);

    // Accepted but never played: expires 7 days after accepting.
    const second = await a.data.sendChallenge(b.username, 4);
    await b.data.respondChallenge(second, true);
    await admin.from("challenges").update({ responded_at: daysAgo(8) }).eq("id", second);
    await tidy();
    assert.equal((await status(second)).status, "expired");

    // A score the other player ignores counts 48 hours after it was entered.
    const third = await a.data.sendChallenge(b.username, 4);
    await b.data.respondChallenge(third, true);
    await a.data.enterChallengeResult(third, 2, 0);
    await admin.from("challenges").update({ result_at: new Date(Date.now() - 47 * 3_600_000).toISOString() }).eq("id", third);
    await tidy();
    assert.equal((await status(third)).status, "accepted");
    await admin.from("challenges").update({ result_at: new Date(Date.now() - 49 * 3_600_000).toISOString() }).eq("id", third);
    await tidy();
    const done = await status(third);
    assert.deepEqual([done.status, done.myGoals, done.theirGoals, !!done.confirmedAt], ["done", 2, 0, true]);
    assert.ok((await a.data.globalData()).matches.some((m) => m.id === third), "counts in the global table");
  });

  test("challenge: accept shows PSN IDs, one enters the result, the other confirms, then it counts", async () => {
    const a = await globalUser("ga", "PsnAlpha");
    const b = await globalUser("gb", "PsnBravo", "GB");
    const hidden = await user("gh");
    await refused(a.data.sendChallenge(hidden.username, 4), 400, /cannot challenge/);
    const c = await a.data.sendChallenge(b.username, 4);
    await refused(a.data.sendChallenge(b.username, 4), 409);
    assert.equal((await b.data.myChallenges()).find((x) => x.id === c)!.psnId, null, "PSN ID before accepting");
    await refused(a.data.respondChallenge(c, true), 403);
    await b.data.respondChallenge(c, true);
    assert.equal((await b.data.myChallenges()).find((x) => x.id === c)!.psnId, "PsnAlpha");
    assert.equal((await a.data.myChallenges()).find((x) => x.id === c)!.psnId, "PsnBravo");

    await b.data.enterChallengeResult(c, 1, 3);
    await refused(b.data.confirmChallengeResult(c, true), 403);
    const seen = (await a.data.myChallenges()).find((x) => x.id === c)!;
    assert.deepEqual([seen.myGoals, seen.theirGoals, seen.enteredByMe], [3, 1, false]);
    assert.ok(!(await a.data.globalData()).matches.some((m) => m.id === c), "counted before confirming");
    await a.data.confirmChallengeResult(c, false);
    await a.data.enterChallengeResult(c, 3, 1);
    await b.data.confirmChallengeResult(c, true);
    const m = (await a.data.globalData()).matches.find((x) => x.id === c)!;
    assert.deepEqual([m.a, m.b, m.goalsA, m.goalsB], [a.id, b.id, 3, 1]);

    // b hides their profile: the challenge still counts for a, but b shows under an alias
    // that cannot be worked out from b's user id.
    await b.data.setGlobalProfile(false, "GB", "PsnBravo");
    const visitor = createClient(url, publishable, { auth: { persistSession: false } });
    const signedIn = (await a.data.globalData()).matches.find((x) => x.id === c)!;
    const again = (await hidden.data.globalData()).matches.find((x) => x.id === c)!;
    assert.equal(signedIn.a, a.id);
    assert.notEqual(signedIn.b, b.id);
    assert.notEqual(signedIn.b, createHash("md5").update(`anon:${b.id}`).digest("hex"), "alias is guessable");
    assert.equal(again.b, signedIn.b, "alias is not stable");
    const { data: pub, error } = await visitor.rpc("public_global_data");
    assert.ifError(error);
    assert.ok(pub);
    assert.ok((pub as GlobalData).matches.some((x) => x.a === a.id && x.b === signedIn.b), "challenge missing for visitors");
    for (const data of [await a.data.globalData(), pub]) {
      assert.ok(!JSON.stringify(data).includes(b.id), "hidden player's id leaks");
    }
  });

  test("group games count only while both players have a public profile", async () => {
    const { ali, id, v, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const matchId = await ali.data.saveMatch(id, null, { sideA: [v.me], sideB: [pid("Hamza")], goalsA: 2, goalsB: 1, halfLength: 4, clubA: "", clubB: "", penaltyWinner: null });
    await hamza.data.confirmMatch(matchId);
    const stranger = await user("gs");
    const counted = async () => (await stranger.data.globalData()).matches.find((x) => x.id === `g:${matchId}`);
    const leaks = async () => {
      const text = JSON.stringify(await stranger.data.globalData());
      return text.includes(ali.id) || text.includes(hamza.id) || text.includes(matchId);
    };

    // A private group's game between two players without public profiles stays out.
    assert.equal(await counted(), undefined, "private group game in global data");
    assert.ok(!(await leaks()), "private players leak into global data");

    // One public player is not enough.
    await ali.data.confirmAdult();
    await ali.data.setGlobalProfile(true, "PK", "");
    assert.equal(await counted(), undefined, "counted without the opponent's consent");
    assert.ok(!JSON.stringify(await stranger.data.globalData()).includes(hamza.id), "opponent's id leaks");

    // Both public: it counts.
    await hamza.data.confirmAdult();
    await hamza.data.setGlobalProfile(true, "PK", "");
    const m = await counted();
    assert.deepEqual([m?.a, m?.b, m?.goalsA, m?.goalsB], [ali.id, hamza.id, 2, 1]);

    // Hiding the profile takes it out again.
    await hamza.data.setGlobalProfile(false, "PK", "");
    assert.equal(await counted(), undefined, "still counted after hiding");
  });

  test("block stops challenges both ways and calls off open ones; reports are stored, not readable", async () => {
    const a = await globalUser("ba", "PsnBlockA");
    const b = await globalUser("bb", "PsnBlockB");
    const c = await a.data.sendChallenge(b.username, 4);
    await b.data.block(a.username);
    assert.equal((await a.data.myChallenges()).find((x) => x.id === c)!.status, "cancelled");
    await refused(a.data.sendChallenge(b.username, 4), 400);
    await refused(b.data.sendChallenge(a.username, 4), 400);
    assert.deepEqual(await b.data.myBlocks(), [a.username]);
    await b.data.block(a.username, false);
    await a.data.sendChallenge(b.username, 4);

    await refused(a.data.report(b.username, "  "), 400);
    await a.data.report(b.username, "Rude in PSN messages");
    const { data } = await admin.from("reports").select("reason").eq("reporter", a.id);
    assert.deepEqual(data, [{ reason: "Rude in PSN messages" }]);
  });

  test("global cards: only with a public profile, and hidden again when the profile is", async () => {
    const a = await globalUser("ca", "PsnCardA");
    const visitor = gameData(createClient(url, publishable, { auth: { persistSession: false } }));
    const code = await share(a, { kind: "player" });
    const seen = await visitor.sharedCard(code);
    assert.equal(seen.groupId, null);
    assert.deepEqual(seen.card, { kind: "player", username: a.username, country: "Pakistan", rating: 0, provisional: true, played: 0, won: 0, drawn: 0, lost: 0 });
    const rank = await visitor.sharedCard(await share(a, { kind: "rank" }));
    assert.equal((rank.card as { username: string }).username, a.username);
    await a.data.setGlobalProfile(false, "PK", "PsnCardA");
    await refused(visitor.sharedCard(code), 404);
    await refused(share(a, { kind: "player" }), 400, /public profile/);
  });
});

describe("card games", () => {
  test("admins add, rename and remove games; members and strangers cannot; football is built in", async () => {
    const { ali, id, v, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const uno = await ali.data.addGame(id, "  UNO ", "ffa");
    await refused(hamza.data.addGame(id, "Rung", "teams"), 403);
    await refused(ali.data.addGame(id, "uno", "ffa"), 409);
    await refused(ali.data.addGame(id, "Football", "teams"), 409);
    await refused(ali.data.addGame(id, "Snap", "pairs" as never), 400);
    await ali.data.renameGame(uno, "Uno");
    await refused(hamza.data.renameGame(uno, "Mine"), 403);
    const seen = (await hamza.data.group(id, hamza.id))!.games;
    assert.deepEqual(seen.map((g) => [g.name, g.format, g.archivedAt]), [["Uno", "ffa", null]]);

    const stranger = await user("cs");
    for (const table of ["games", "card_results"]) {
      const { data } = await stranger.db.from(table).select("*").eq("group_id", id);
      assert.equal((data ?? []).length, 0, `${table} readable by a stranger`);
    }
    await refused(stranger.data.addGame(id, "Bluff", "ffa"), 404);

    // No results: removing deletes it.
    const snap = await ali.data.addGame(id, "Snap", "ffa");
    await ali.data.removeGame(snap);
    assert.ok(!(await ali.data.group(id, ali.id))!.games.some((g) => g.id === snap));
  });

  test("results: finishing order checked; members enter only games they played; admins edit and delete", async () => {
    const { ali, id, v, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const uno = await ali.data.addGame(id, "UNO", "ffa");
    const rung = await ali.data.addGame(id, "Rung", "teams");
    const [me, h, b, u, s] = [v.me, pid("Hamza"), pid("Bilal"), pid("Usman"), pid("Saad")];

    await refused(hamza.data.saveCardResult(id, null, uno, [b, u, s]), 403, /played in/);
    const r1 = await hamza.data.saveCardResult(id, null, uno, [h, b, me]);
    await refused(ali.data.saveCardResult(id, null, uno, [me]), 400);
    await refused(ali.data.saveCardResult(id, null, uno, [me, b, me]), 400, /once/);
    await refused(ali.data.saveCardResult(id, null, rung, [me, b, h]), 400, /pair/);
    await refused(ali.data.saveCardResult(id, null, uno, [me, b, "00000000-0000-0000-0000-000000000000"]), 400, /Unknown/);
    const r2 = await ali.data.saveCardResult(id, null, rung, [me, b, h, u]);

    // Edits and deletes are for admins.
    await refused(hamza.data.saveCardResult(id, r1, uno, [me, h, b]), 403);
    await refused(hamza.data.deleteCardResult(r1), 403);
    await ali.data.saveCardResult(id, r1, uno, [me, h, b]);
    let data = (await hamza.data.group(id, hamza.id))!;
    assert.deepEqual(data.cardResults.find((r) => r.id === r1)!.placings, [me, h, b]);
    await ali.data.deleteCardResult(r2);
    data = (await hamza.data.group(id, hamza.id))!;
    assert.deepEqual(data.cardResults.map((r) => r.id), [r1]);

    // A removed player cannot be picked for a new result; a removed game neither, but it keeps its results.
    await ali.data.removePlayer(s);
    await refused(ali.data.saveCardResult(id, null, uno, [me, s]), 400, /removed/);
    await ali.data.removeGame(uno);
    data = (await ali.data.group(id, ali.id))!;
    assert.ok(data.games.find((g) => g.id === uno)!.archivedAt, "game with results was deleted");
    assert.equal(data.cardResults.length, 1);
    await refused(ali.data.saveCardResult(id, null, uno, [me, b]), 400, /removed/);
    await ali.data.restoreGame(uno);
    await ali.data.saveCardResult(id, null, uno, [me, b]);

    // A game from another group cannot be used.
    const other = await hostel();
    const theirs = await other.ali.data.addGame(other.id, "Bluff", "ffa");
    await refused(ali.data.saveCardResult(id, null, theirs, [me, b]), 404);
  });

  test("merging a guest moves their card results; refused when the two played the same card game", async () => {
    const { ali, id, v, pid } = await hostel();
    const uno = await ali.data.addGame(id, "UNO", "ffa");
    const [me, b, u, z] = [v.me, pid("Bilal"), pid("Usman"), pid("Zain")];
    await ali.data.saveCardResult(id, null, uno, [me, u, z]);
    const bilals = await ali.data.saveCardResult(id, null, uno, [b, me]);
    // Usman and Zain played the same game: merging them would put one player in it twice.
    await refused(ali.data.mergePlayers(u, z), 400, /same match/);
    // Bilal and Zain never did: Bilal's result moves to Zain.
    await ali.data.mergePlayers(b, z);
    const data = (await ali.data.group(id, ali.id))!;
    assert.deepEqual(data.cardResults.find((r) => r.id === bilals)!.placings, [z, me]);
    assert.ok(!data.players.some((p) => p.id === b), "merged guest still in the group");
  });

  test("a game result sent with the phone's id is saved once (#46)", async () => {
    const { ali, id, v, pid } = await hostel();
    const uno = await ali.data.addGame(id, "UNO", "ffa");
    const placings = [v.me, pid("Hamza"), pid("Bilal")];
    const count = async () => (await ali.data.group(id, ali.id))!.cardResults.length;
    const now = () => new Date().toISOString();
    const again = crypto.randomUUID();
    const first = await ali.data.saveCardResultOnce(id, uno, placings, again, now());
    assert.equal(await ali.data.saveCardResultOnce(id, uno, placings, again, now()), first);
    const atOnce = crypto.randomUUID();
    await Promise.all([ali.data.saveCardResultOnce(id, uno, placings, atOnce, now()), ali.data.saveCardResultOnce(id, uno, placings, atOnce, now())]);
    assert.equal(await count(), 2);
  });
});

describe("push notifications", () => {
  const pushConfig = { url, publishableKey: publishable, secretKey: secret, vapidPublic: "unused", vapidPrivate: "unused" };
  const token = async (u: User) => (await u.db.auth.getSession()).data.session!.access_token;
  /** Turns notifications on for a made-up phone of this user. */
  async function phone(u: User, name = "phone") {
    const endpoint = `https://push.example.test/${u.username}/${name}`;
    assert.ifError((await u.db.rpc("save_push_subscription", { endpoint, p256dh: "key", auth: "secret" })).error);
    return endpoint;
  }
  /** Sends the queue through the server code, recording what would reach each phone. */
  async function flush(by: User, gone: string[] = []) {
    const got: { endpoint: string; title: string; body: string; url: string; tag: string }[] = [];
    await flushPush(pushConfig, await token(by), async (sub, payload) => {
      if (gone.includes(sub.endpoint)) throw Object.assign(new Error("gone"), { statusCode: 410 });
      got.push({ endpoint: sub.endpoint, ...JSON.parse(payload) });
    });
    return got;
  }

  test("friend requests and challenges reach the other player's phones, never your own", async () => {
    await flush(await user("pushwarm")); // Empty the queue left by other tests.
    const a = await user("pa");
    const b = await user("pb");
    const bPhone = await phone(b);
    const bLaptop = await phone(b, "laptop");
    const aPhone = await phone(a);

    await a.data.sendFriendRequest(b.username);
    let got = await flush(a);
    assert.deepEqual(got.map((g) => g.endpoint).sort(), [bLaptop, bPhone].sort());
    assert.equal(got[0].title, "Friend request");
    assert.match(got[0].body, new RegExp(`@${a.username}`));
    assert.equal(got[0].url, "/friends");
    assert.deepEqual(await flush(a), [], "sent once only");

    const request = (await b.data.myFriends()).find((f) => f.status === "received")!;
    await b.data.respondFriendRequest(request.id, true);
    got = await flush(b);
    assert.deepEqual(got.map((g) => [g.endpoint, g.title]), [[aPhone, "New friend"]]);

    for (const u of [a, b]) {
      await u.data.confirmAdult();
      await u.data.setGlobalProfile(true, "PK", `Psn${u.username}`.slice(0, 16));
    }
    const c = await a.data.sendChallenge(b.username, 4);
    got = await flush(a);
    assert.deepEqual(new Set(got.map((g) => g.title)), new Set(["New challenge"]));
    await b.data.respondChallenge(c, true);
    assert.deepEqual((await flush(b)).map((g) => [g.endpoint, g.title]), [[aPhone, "Challenge accepted"]]);
    await b.data.enterChallengeResult(c, 3, 1);
    got = await flush(b);
    assert.deepEqual(got.map((g) => [g.endpoint, g.title]), [[aPhone, "Confirm the score"]]);
    assert.match(got[0].body, /1–3 \(you first\)/);
  });

  test("admins hear about disputes and join requests; a phone that is gone is forgotten", async () => {
    const { ali, v, id, pid } = await hostel();
    const aliPhone = await phone(ali);
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const m = await ali.data.saveMatch(id, null, { halfLength: 4, clubA: "", clubB: "", penaltyWinner: null, sideA: [v.me], sideB: [pid("Hamza")], goalsA: 2, goalsB: 1 });
    await hamza.data.disputeMatch(m, 1, 2, "");
    let got = await flush(hamza);
    assert.deepEqual(got.map((g) => [g.endpoint, g.title, g.url]), [[aliPhone, "Score disputed", `/groups/${id}?tab=matches`]]);

    await ali.data.updateGroup({ ...(await ali.data.group(id, ali.id))!.group, joinApproval: true });
    const newbie = await user("newbie");
    assert.equal((await newbie.data.join(v.inviteCode!, null)).status, "pending");
    got = await flush(newbie, [aliPhone]);
    assert.equal(got.length, 0);
    const { data: left } = await admin.from("push_subscriptions").select("endpoint").eq("user_id", ali.id);
    assert.deepEqual(left, [], "the gone phone was removed");
  });

  test("Chain Five: your turn reaches your phone, and everyone hears who won", async () => {
    const { ali, v, id, pid } = await hostel();
    const aliPhone = await phone(ali);
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const hamzaPhone = await phone(hamza);
    const game = await ali.data.chainCreate(id);
    await hamza.data.chainJoin(game);
    await ali.data.chainStart(game, 2);
    // Ali goes first, and started it himself: nothing yet.
    assert.deepEqual(await flush(ali), []);
    await admin.from("chain_hands").update({ cards: ["4S", "AD", "8H", "KD", "2D", "3D", "5D"] }).eq("game_id", game).eq("user_id", ali.id);
    await ali.data.chainPlay(game, "4S", 4);
    let got = await flush(ali);
    assert.deepEqual(got.map((g) => [g.endpoint, g.title, g.url]), [[hamzaPhone, "Your turn in Chain Five", `/groups/${id}?tab=chain`]]);
    assert.match(got[0].body, /played the 4♠ in Hostel 4B\. Your move\./);
    assert.equal(got[0].tag, `chain-${game}`);

    // Blue's winning move: Hamza hears it; Ali made it, so he doesn't.
    const board = Array(100).fill("");
    for (const c of [1, 2, 3, 4, 10, 20, 30]) board[c] = "0";
    await admin.from("chain_games").update({ board, lines: [{ team: 0, cells: [0, 1, 2, 3, 4] }], locked: [0, 1, 2, 3, 4], turn: 0 }).eq("id", game);
    await admin.from("chain_hands").update({ cards: ["8H", "AD", "2D", "3D", "5D", "6D", "7D"] }).eq("game_id", game).eq("user_id", ali.id);
    await flush(ali); // Setting the turn back to Ali here counts as his turn coming round.
    await ali.data.chainPlay(game, "8H", 40);
    got = await flush(ali);
    assert.deepEqual(got.map((g) => [g.endpoint, g.title, g.body]), [[hamzaPhone, "Chain Five: game over", "Blue won the game in Hostel 4B."]]);
    void aliPhone;
  });

  test("subscriptions and the queue are private; only the server sends", async () => {
    const a = await user("pc");
    const b = await user("pd");
    const endpoint = await phone(a);
    for (const table of ["push_subscriptions", "push_outbox"]) {
      const { data } = await a.db.from(table).select("*");
      assert.equal((data ?? []).length, 0, `${table} readable`);
    }
    assert.ok((await a.db.rpc("push_take")).error, "players cannot take the queue");
    assert.ok((await a.db.rpc("push_forget", { endpoints: [endpoint] })).error, "players cannot forget phones");
    assert.ok((await a.db.rpc("gn_notify", { uid: b.id, title: "x", body: "x", url: "/", tag: "" })).error, "players cannot queue");
    // Someone else's endpoint: saving it moves it to you (it is that browser's), removing it does not.
    assert.ifError((await b.db.rpc("remove_push_subscription", { endpoint })).error);
    const { data: still } = await admin.from("push_subscriptions").select("user_id").eq("endpoint", endpoint);
    assert.deepEqual(still, [{ user_id: a.id }]);
    await assert.rejects(flushPush(pushConfig, "not-a-token"), /unauthorized/);
    // Turning off removes it.
    assert.ifError((await a.db.rpc("remove_push_subscription", { endpoint })).error);
    const { data: none } = await admin.from("push_subscriptions").select("user_id").eq("endpoint", endpoint);
    assert.deepEqual(none, []);
  });
});

describe("first names", () => {
  test("only letters, at most 30, saved on your own profile only, and shown in groups in place of the username", async () => {
    const early = await user("early", false);
    await refused(early.data.setFirstName("Ali"), 404, /username first/);

    const { ali, id, v, pid } = await hostel();
    await refused(ali.data.setFirstName("   "), 400, /required/);
    await refused(ali.data.setFirstName("Ali123"), 400, /letters/);
    await refused(ali.data.setFirstName("x".repeat(31)), 400, /30/);
    await ali.data.setFirstName("  Muhammad   Ali ");
    assert.equal((await ali.data.profiles([ali.id])).get(ali.id)?.displayName, "Muhammad Ali");
    await ali.data.setFirstName("Ali");

    // The profile cannot be written directly.
    const { error } = await ali.db.from("profiles").update({ display_name: "Hack" }).eq("id", ali.id);
    assert.ok(error, "profiles writable");

    // In the group: Ali by first name; Hamza, who claimed the guest "Hamza", keeps that name.
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    await hamza.data.setFirstName("Hamid");
    const data = (await ali.data.group(id, ali.id))!;
    const named = withFirstNames(data, await ali.data.profiles(data.players.flatMap((p) => (p.userId ? [p.userId] : []))));
    assert.equal(named.players.find((p) => p.userId === ali.id)?.name, "Ali");
    assert.equal(named.players.find((p) => p.userId === hamza.id)?.name, "Hamza");
  });
});

describe("Chain Five", () => {
  /** Puts the game in a known state: whose turn, chips on the board, and the cards in a hand. */
  async function arrange(game: string, set: { turn?: number; chips?: Record<number, string>; hand?: [string, string[]] }) {
    const row = await admin.from("chain_games").select("board").eq("id", game).single();
    assert.ifError(row.error);
    const board = row.data.board as string[];
    for (const [cell, team] of Object.entries(set.chips ?? {})) board[Number(cell)] = team;
    assert.ifError((await admin.from("chain_games").update({ board, dead_used: false, ...(set.turn !== undefined ? { turn: set.turn } : {}) }).eq("id", game)).error);
    if (set.hand) assert.ifError((await admin.from("chain_hands").update({ cards: set.hand[1] }).eq("game_id", game).eq("user_id", set.hand[0])).error);
  }

  test("lobby: members join, one open game a group, only the host starts, strangers are kept out", async () => {
    const { ali, id, v, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const stranger = await user("zed");
    const game = await ali.data.chainCreate(id);
    await refused(ali.data.chainCreate(id), 409);
    await refused(stranger.data.chainJoin(game), 404);
    await refused(ali.data.chainStart(game, 2), 400);
    await hamza.data.chainJoin(game);
    await refused(hamza.data.chainStart(game, 2), 403);
    await ali.data.chainStart(game, 2);
    await refused(stranger.data.chainJoin(game), 404);

    const seen = await hamza.data.group(id, hamza.id);
    assert.equal(seen!.chain!.game.status, "playing");
    assert.equal(seen!.chain!.hand.length, 7);
    assert.equal(seen!.chain!.game.deckLeft, 104 - 14);
    // Hands are secret, the deck too; strangers see no game at all.
    assert.equal((await hamza.db.from("chain_hands").select("*").eq("user_id", ali.id)).data!.length, 0);
    assert.equal((await hamza.db.from("chain_private").select("*")).data?.length ?? 0, 0);
    assert.equal((await stranger.db.from("chain_games").select("*").eq("id", game)).data!.length, 0);
  });

  test("moves: your turn only, the right card on the right space, lines found, Jacks, dead cards and a win", async () => {
    const { ali, id, v, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const game = await ali.data.chainCreate(id);
    await hamza.data.chainJoin(game);
    await ali.data.chainStart(game, 2);
    const state = async (u: User) => (await u.data.group(id, u.id))!.chain!;

    // Ali (seat 0, blue) finishes row 0 with the corner: one line, locked.
    await arrange(game, { turn: 0, chips: { 1: "0", 2: "0", 3: "0" }, hand: [ali.id, ["4S", "AD", "8H", "KD", "2D", "3D", "5D"]] });
    await refused(hamza.data.chainPlay(game, "4S", 4), 403, /turn/i);
    await refused(ali.data.chainPlay(game, "QS", 4), 400, /hand/);
    await refused(ali.data.chainPlay(game, "AD", 4), 400, /same card/);
    await refused(ali.data.chainPlay(game, "4S", 0), 400, /corner/);
    await ali.data.chainPlay(game, "4S", 4);
    let s = await state(ali);
    assert.deepEqual(s.game.lines, [{ team: 0, cells: [0, 1, 2, 3, 4] }]);
    assert.equal(s.game.turn, 1);
    assert.equal(s.hand.length, 7, "drew a new card");
    assert.equal(s.game.discards["0"], "4S");

    // Hamza's one-eyed Jack cannot take a chip in a line, but can take another.
    await arrange(game, { chips: { 55: "0" }, hand: [hamza.id, ["JS", "2C", "3C", "4C", "5C", "6C", "7C"]] });
    await refused(hamza.data.chainPlay(game, "JS", 2), 400, /line/);
    await hamza.data.chainPlay(game, "JS", 55);
    s = await state(hamza);
    assert.equal(s.game.board[55], "");
    assert.equal(s.game.lastMove?.kind, "remove");

    // A dead card swaps once a turn.
    const kd = BOARD_CELLS("KD");
    await arrange(game, { turn: 0, chips: { [kd[0]]: "1", [kd[1]]: "1" } });
    await ali.data.chainDeadCard(game, "KD");
    await refused(ali.data.chainDeadCard(game, (await state(ali)).hand.find((c) => c !== "8H")!), 400);

    // Column 0 shares the corner with row 0: the second line wins it for blue.
    await arrange(game, { turn: 0, chips: { 10: "0", 20: "0", 30: "0" }, hand: [ali.id, ["8H", "AD", "2D", "3D", "5D", "6D", "7D"]] });
    await ali.data.chainPlay(game, "8H", 40);
    s = await state(hamza);
    assert.equal(s.game.status, "done");
    assert.equal(s.game.winner, 0);
    assert.equal(s.game.lines.length, 2);
    await refused(hamza.data.chainPlay(game, "2C", 55), 400);
    // A finished game makes room for a new one.
    await hamza.data.chainCreate(id);
  });

  test("stuck: with no card that can be played, any card swaps, as often as needed", async () => {
    const { ali, id, v, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const game = await ali.data.chainCreate(id);
    await hamza.data.chainJoin(game);
    await ali.data.chainStart(game, 2);
    // Ali holds a dead King and a one-eyed Jack, has already swapped this turn, and the board has
    // no green chip to take off: stuck. The Jack can still be swapped.
    const kd = BOARD_CELLS("KD");
    await arrange(game, { turn: 0, chips: { [kd[0]]: "0", [kd[1]]: "0" }, hand: [ali.id, ["KD", "JS"]] });
    assert.ifError((await admin.from("chain_games").update({ dead_used: true }).eq("id", game)).error);
    await ali.data.chainDeadCard(game, "JS");
    const hand = (await ali.data.group(id, ali.id))!.chain!.hand;
    assert.equal(hand.length, 2);
    assert.equal(hand[0], "KD", "the Jack went; a new card came");
    // With a card that can be played, the normal rules are back: one swap a turn, never a Jack.
    await arrange(game, { turn: 0, hand: [ali.id, ["8H", "KD", "JS"]] });
    await refused(ali.data.chainDeadCard(game, "JS"), 400, /Jack/);
    assert.ifError((await admin.from("chain_games").update({ dead_used: true }).eq("id", game)).error);
    await refused(ali.data.chainDeadCard(game, "KD"), 400, /one dead card/);
  });

  test("players who leave: the host passes on, the start drops them, and their turn can be skipped", async () => {
    const { ali, id, v, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const bilal = await user("bilal");
    assert.equal((await bilal.data.join(v.inviteCode!, pid("Bilal"))).status, "joined");
    const state = async (u: User) => (await u.data.group(id, u.id))!.chain!.game;

    // Ali made the game and leaves its lobby: Hamza is the host now and can start it.
    const game = await ali.data.chainCreate(id);
    await hamza.data.chainJoin(game);
    await bilal.data.chainJoin(game);
    await ali.data.chainLeave(game);
    assert.equal((await state(hamza)).createdBy, hamza.id);
    await ali.data.chainJoin(game);
    // Bilal leaves the group from the lobby: starting deals only Hamza and Ali.
    await bilal.data.leaveGroup(id);
    await hamza.data.chainStart(game, 2);
    let g = await state(hamza);
    assert.deepEqual(g.seats, [hamza.id, ali.id]);

    // Hamza's turn, and he is still here: nobody can skip him.
    await arrange(game, { turn: 0 });
    await refused(ali.data.chainSkip(game), 400, /still have time/);
    // He leaves the group: Ali skips his turn and plays on.
    await hamza.data.leaveGroup(id);
    await ali.data.chainSkip(game);
    g = await state(ali);
    assert.equal(g.turn, 1);
    assert.equal(g.lastMove?.kind, "skip");
  });

  test("turn timer: the host sets it; once a turn's time is up, the others can skip it", async () => {
    const { ali, id, v, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const game = await ali.data.chainCreate(id);
    await hamza.data.chainJoin(game);
    const state = async (u: User) => (await u.data.group(id, u.id))!.chain!.game;
    assert.equal((await state(ali)).turnLimit, 720, "12 hours unless changed");
    await refused(hamza.data.chainSetTurnLimit(game, 10), 403);
    await refused(ali.data.chainSetTurnLimit(game, 7), 400);
    await ali.data.chainSetTurnLimit(game, 10);
    await ali.data.chainStart(game, 2);
    await refused(ali.data.chainSetTurnLimit(game, null), 400, /before the game starts/);

    // Ali's turn (seat 0). Hamza can't skip him while he has time, and Ali can't skip himself.
    await refused(hamza.data.chainSkip(game), 400, /still have time/);
    await refused(ali.data.chainSkip(game), 400, /your turn/);
    // Eleven minutes later: Hamza skips him, and Hamza's own clock starts.
    const past = new Date(Date.now() - 11 * 60_000).toISOString();
    assert.ifError((await admin.from("chain_games").update({ turn_started_at: past }).eq("id", game)).error);
    await hamza.data.chainSkip(game);
    const g = await state(hamza);
    assert.equal(g.turn, 1);
    assert.deepEqual(g.lastMove, { seat: 0, card: null, cell: null, kind: "skip", reason: "time" });
    assert.ok(Date.now() - Date.parse(g.turnStartedAt) < 60_000, "a new turn, a new clock");
  });

  test("a won game stays when whoever made it deletes their account; an admin can end an open one", async () => {
    const { ali, id, v, pid } = await hostel();
    const hamza = await hamzaJoins(v.inviteCode!, pid("Hamza"));
    const won = await hamza.data.chainCreate(id);
    await ali.data.chainJoin(won);
    await hamza.data.chainStart(won, 2);
    assert.ifError((await admin.from("chain_games").update({ status: "done", winner: 0, finished_at: new Date().toISOString() }).eq("id", won)).error);
    const open = await hamza.data.chainCreate(id);
    await hamza.data.deleteAccount();
    const left = await admin.from("chain_games").select("id, created_by").in("id", [won, open]).order("created_at");
    assert.deepEqual(left.data, [{ id: won, created_by: null }, { id: open, created_by: null }]);
    await ali.data.chainEnd(open);
  });
});

/** The two spaces of a card on the Chain Five board. */
function BOARD_CELLS(card: string) {
  return CHAIN_BOARD.flatMap((c, i) => (c === card ? [i] : []));
}

describe("error reports", () => {
  test("anyone can report, the same error counts up, and only app admins can read them", async () => {
    const visitor = createClient(url, publishable, { auth: { persistSession: false } });
    const ali = await user("ali");
    const boss = await user("boss");
    assert.ifError((await admin.from("app_admins").insert({ user_id: boss.id })).error);
    const message = `table missing ${stamp}`;
    const report = { source: "data", message, code: "PGRST205", path: "/groups/:id", detail: "", version: "abc1234" };
    assert.ifError((await visitor.rpc("report_error", report)).error);
    assert.ifError((await ali.db.rpc("report_error", report)).error);
    assert.ifError((await ali.db.rpc("report_error", { ...report, path: "/friends" })).error);
    // Not a known source: ignored. A long message is cut short.
    assert.ifError((await ali.db.rpc("report_error", { ...report, source: "nope" })).error);
    assert.ifError((await ali.db.rpc("report_error", { ...report, message: `${message} ${"x".repeat(500)}` })).error);

    // Nobody reads the table directly, and only admins get the summary.
    assert.deepEqual((await ali.db.from("error_reports").select("*")).data ?? [], []);
    assert.deepEqual((await ali.db.from("app_admins").select("*")).data ?? [], []);
    await refused(ali.data.errorSummary(), 403);
    assert.equal(await ali.data.isAppAdmin(), false);
    assert.equal(await boss.data.isAppAdmin(), true);

    const mine = (await boss.data.errorSummary(1)).filter((r) => r.message.startsWith(message));
    const group = mine.find((r) => r.path === "/groups/:id" && r.message === message)!;
    assert.equal(group.count, 2);
    assert.equal(group.today, 2);
    assert.equal(group.version, "abc1234");
    assert.equal(group.source, "data");
    assert.ok(mine.some((r) => r.path === "/friends" && r.count === 1));
    const long = mine.find((r) => r.message.length > message.length)!;
    assert.equal(long.message.length, 300);
    assert.equal(mine.length, 3);
    assert.equal((await admin.from("error_reports").select("last_user").eq("fingerprint", group.fingerprint).single()).data!.last_user, ali.id);
    await admin.from("error_reports").delete().like("message", `${message}%`);
  });
});
