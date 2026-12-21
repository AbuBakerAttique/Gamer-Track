// The rules in the database, tested as real signed-in users against local Supabase
// (`supabase start`). Run: npm run test:db
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { DataError, gameData, type GameData } from "../src/lib/data";
import { groupView } from "../src/lib/game/views";
import type { GroupView } from "../src/lib/game/types";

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

  test("5-2 with 4 minute halves gives 1024 and 976, Goal Points 8 and 2; edit and delete recalculate", async () => {
    const { ali, v, id, pid } = await hostel();
    const m = { sideA: [v.me], sideB: [pid("Hamza")], halfLength: 4, clubA: "Arsenal", clubB: "", penaltyWinner: null };
    const matchId = await ali.data.saveMatch(id, null, { ...m, goalsA: 5, goalsB: 2 });
    let av = await view(ali, id);
    const row = (x: GroupView, p: string) => x.tables.season["1v1"].unranked.find((r) => r.playerId === p)!;
    assert.equal(row(av, v.me).rating, 1024);
    assert.equal(row(av, pid("Hamza")).rating, 976);
    assert.equal(row(av, v.me).goalPoints, 8);
    assert.equal(row(av, pid("Hamza")).goalPoints, 2);
    assert.equal(av.matches[0].clubA, "Arsenal");

    await ali.data.saveMatch(id, matchId, { ...m, goalsA: 1, goalsB: 2 });
    av = await view(ali, id);
    assert.equal(row(av, v.me).rating, 984);
    assert.equal(row(av, pid("Hamza")).goalPoints, 5);

    await ali.data.deleteMatch(matchId);
    av = await view(ali, id);
    assert.equal(row(av, v.me).played, 0);
    assert.equal(av.matches.length, 0);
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
    let sentAt = 0;
    const arrived = await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("no change signal within 5 seconds")), 5000);
      hamza.db
        .channel(`group:${id}`)
        .on("broadcast", { event: "changed" }, () => {
          if (!sentAt) return;
          clearTimeout(timer);
          resolve(Date.now());
        })
        .subscribe(async (status) => {
          if (status !== "SUBSCRIBED") return;
          sentAt = Date.now();
          await ali.data.saveMatch(id, null, { sideA: [v.me], sideB: [pid("Hamza")], goalsA: 2, goalsB: 0, halfLength: 4, clubA: "", clubB: "", penaltyWinner: null });
        });
    });
    assert.ok(arrived - sentAt < 2000, `took ${arrived - sentAt} ms`);
    await hamza.db.removeAllChannels();
  });
});
