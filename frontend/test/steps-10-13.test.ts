import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { canConfirm, canDispute, matchStatus } from "../src/lib/game/confirm";
import { countedMatches, globalTable, timeLeft, type GlobalMatch } from "../src/lib/game/global";
import { readyOpponent, readyPlayers } from "../src/lib/game/ready";
import { parseFullTime } from "../src/lib/game/scan";
import type { GroupData, Match, Player } from "../src/lib/game/types";
import { Stats } from "../src/lib/game/views";
import { one } from "./helpers";

const player = (id: string, extra: Partial<Player> = {}): Player => ({
  id,
  groupId: "g",
  name: id.toUpperCase(),
  userId: `u-${id}`,
  role: "member",
  removedAt: null,
  createdAt: "2026-01-01T00:00:00Z",
  publicAgreed: false,
  readyUntil: null,
  ...extra,
});

const group = (matches: Match[], players = ["a", "b", "c", "d"].map((id) => player(id))): GroupData => ({
  group: {
    id: "g",
    name: "G",
    createdBy: null,
    defaultHalfLength: 4,
    winLimit: 3,
    inviteCode: "",
    joinApproval: false,
    banterBadges: false,
  chainFive: false,
    publicRequested: false,
    createdAt: "2026-01-01T00:00:00Z",
  },
  players,
  sessions: [],
  matches,
  joinRequests: [],
  games: [],
  cardResults: [],
});

describe("confirmation and disputes", () => {
  test("unconfirmed until confirmed, confirmed by itself after 24 hours, disputed above both", () => {
    const m = one("a", "b", 2, 1, { playedAt: "2026-12-20T10:00:00.000Z" });
    assert.equal(matchStatus(m, "2026-12-20T20:00:00.000Z"), "unconfirmed");
    assert.equal(matchStatus(m, "2026-12-21T10:00:00.000Z"), "confirmed");
    assert.equal(matchStatus({ ...m, confirmedAt: "2026-12-20T11:00:00.000Z" }, "2026-12-20T12:00:00.000Z"), "confirmed");
    assert.equal(matchStatus({ ...m, disputedAt: "2026-12-20T11:00:00.000Z" }, "2026-12-25T00:00:00.000Z"), "disputed");
  });

  test("an opponent of whoever entered it confirms; teammates, the entrant and outsiders cannot", () => {
    const now = "2026-12-01T18:30:00.000Z";
    const m = { ...one("a", "b", 1, 0), playedAt: "2026-12-01T18:10:00.000Z", createdBy: "u-a" };
    const data = group([m]);
    assert.equal(canConfirm(data, m, "u-b", now), true);
    assert.equal(canConfirm(data, m, "u-a", now), false);
    assert.equal(canConfirm(data, m, "u-c", now), false);
    const pair = { ...m, sideA: ["a", "c"], sideB: ["b", "d"] };
    assert.equal(canConfirm(group([pair]), pair, "u-c", now), false, "teammate of the entrant");
    assert.equal(canConfirm(group([pair]), pair, "u-d", now), true);
    assert.equal(canDispute(data, m, "u-a", now), true);
    assert.equal(canDispute(data, m, "u-c", now), false);
    assert.equal(canDispute(data, { ...m, disputedAt: now }, "u-b", now), false);
    assert.equal(canDispute(data, m, "u-b", "2026-12-08T18:00:00.000Z"), true, "within 7 days");
    assert.equal(canDispute(data, m, "u-b", "2026-12-08T18:30:00.000Z"), false, "over 7 days");
  });

  test("a disputed match leaves the tables until settled", () => {
    const won = one("a", "b", 5, 2);
    const disputed = { ...one("b", "a", 3, 0), disputedAt: "2026-12-01T20:00:00.000Z" };
    const stats = new Stats(group([won, disputed]), "2026-12-20T00:00:00.000Z");
    const a = stats.tables(stats.season)["1v1"].unranked.find((r) => r.playerId === "a")!;
    assert.equal(a.played, 1);
    assert.equal(a.rating, 35);
  });
});

describe("ready to play", () => {
  const now = "2026-12-21T18:00:00.000Z";
  const later = "2026-12-21T20:00:00.000Z";
  const ratings: Record<string, number> = { a: 1000, b: 1010, c: 1100, d: 1005 };

  test("only players with an account and time left are ready", () => {
    const data = group([], [
      player("a", { readyUntil: later }),
      player("b", { readyUntil: "2026-12-21T17:00:00.000Z" }),
      player("c", { userId: null, readyUntil: later }),
      player("d"),
    ]);
    assert.deepEqual(readyPlayers(data, now).map((r) => r.playerId), ["a"]);
  });

  test("closest rating, skipping whoever you played last, with a reason", () => {
    const players = ["a", "b", "c", "d"].map((id) => player(id, { readyUntil: later }));
    const pick = (matches: Match[]) => readyOpponent(group(matches, players), "a", now, (id) => ratings[id], (id) => id.toUpperCase());
    assert.equal(pick([])!.playerId, "d");
    const s = pick([one("a", "d", 1, 0)])!;
    assert.equal(s.playerId, "b");
    assert.match(s.reason, /B is ready and closest to your rating \(10 apart\), and you played D last\./);
  });

  test("no suggestion when you are not ready or nobody else is", () => {
    const solo = group([], [player("a", { readyUntil: later }), player("b")]);
    assert.equal(readyOpponent(solo, "a", now, () => 1000, (id) => id), null);
    assert.equal(readyOpponent(solo, "b", now, () => 1000, (id) => id), null);
  });
});

describe("global rating", () => {
  const gm = (id: string, a: string, b: string, goalsA: number, goalsB: number, confirmedAt: string): GlobalMatch => ({ id, a, b, goalsA, goalsB, halfLength: 4, confirmedAt });

  test("only the first 3 confirmed results between a pair in a month count", () => {
    const ms = [1, 2, 3, 4].map((n) => gm(`m${n}`, "x", "y", 1, 0, `2026-12-0${n}T10:00:00.000Z`));
    ms.push(gm("m5", "y", "x", 1, 0, "2027-01-02T10:00:00.000Z"));
    assert.deepEqual(countedMatches(ms).map((m) => m.id), ["m1", "m2", "m3", "m5"]);
  });

  test("same goal-based points as groups; provisional under 10 counted matches; only public players listed", () => {
    const players = [
      { id: "x", username: "xa", country: "PK" },
      { id: "y", username: "yb", country: "GB" },
    ];
    const rows = globalTable({ players, matches: [gm("m1", "x", "hidden", 5, 2, "2026-12-01T10:00:00.000Z")] });
    assert.deepEqual(rows.map((r) => [r.username, r.rating, r.played, r.provisional]), [
      ["xa", 35, 1, true],
      ["yb", 0, 0, true],
    ]);
  });
  test("points: win 3, draw 1, plus 1 per goal scaled to 4-minute halves", () => {
    const players = [
      { id: "x", username: "xa", country: "" },
      { id: "y", username: "yb", country: "" },
    ];
    const rows = globalTable({
      players,
      matches: [gm("m1", "x", "y", 3, 1, "2026-12-01T10:00:00.000Z"), { ...gm("m2", "x", "y", 2, 2, "2026-12-02T10:00:00.000Z"), halfLength: 6 }],
    });
    const pts = Object.fromEntries(rows.map((r) => [r.username, r.points]));
    // xa: win 3 + 3 goals, then draw 1 + 2 goals in 6-minute halves (1.33) = 8.33 -> 8. yb: 1 goal, then 1 + 1.33 = 3.33 -> 3.
    assert.deepEqual(pts, { xa: 8, yb: 3 });
  });

  test("points: a shootout win after a draw adds 1, like in groups", () => {
    const players = [
      { id: "x", username: "xa", country: "" },
      { id: "y", username: "yb", country: "" },
    ];
    const rows = globalTable({ players, matches: [{ ...gm("m1", "x", "y", 1, 1, "2026-12-01T10:00:00.000Z"), penalty: "a" }] });
    assert.deepEqual(Object.fromEntries(rows.map((r) => [r.username, r.points])), { xa: 3, yb: 2 });
  });
});

describe("photo entry", () => {
  test("score and clubs on one line", () => {
    assert.deepEqual(parseFullTime("FULL TIME\nARSENAL 3 - 1 CHELSEA\n90:00"), { goalsA: 3, goalsB: 1, clubA: "ARSENAL", clubB: "CHELSEA" });
  });
  test("clubs on the lines above and below; a clock is not a score", () => {
    assert.deepEqual(parseFullTime("90:00\nReal Madrid\n2:2\nBarcelona"), { goalsA: 2, goalsB: 2, clubA: "Real Madrid", clubB: "Barcelona" });
    assert.deepEqual(parseFullTime("FT 90:00 MCI 0 – 4 LIV"), { goalsA: 0, goalsB: 4, clubA: "MCI", clubB: "LIV" });
  });
  test("nothing that looks like a score gives nothing", () => {
    assert.equal(parseFullTime("Match facts\nPossession 55% 45%"), null);
    assert.equal(parseFullTime("Attendance 45:00"), null);
  });
});

describe("challenge deadlines", () => {
  test("time left reads in days, then hours", () => {
    const now = "2026-12-20T12:00:00.000Z";
    assert.equal(timeLeft("2026-12-27T12:00:00.000Z", now), "7 days");
    assert.equal(timeLeft("2026-12-22T11:00:00.000Z", now), "47 hours");
    assert.equal(timeLeft("2026-12-20T13:30:00.000Z", now), "1 hour");
    assert.equal(timeLeft("2026-12-20T12:20:00.000Z", now), "less than an hour");
  });
});

test("global table: in the first 10 games, anyone who has played comes before new players, by points", () => {
  const gm = (id: string, a: string, b: string, goalsA: number, goalsB: number, confirmedAt: string): GlobalMatch => ({ id, a, b, goalsA, goalsB, halfLength: 4, confirmedAt });
  const players = ["a", "b", "c", "d"].map((id) => ({ id, username: id, country: "" }));
  const rows = globalTable({
    players,
    matches: [gm("m1", "a", "b", 3, 0, "2026-12-01T10:00:00.000Z"), gm("m2", "a", "b", 2, 1, "2026-12-02T10:00:00.000Z")],
  });
  // b lost twice and is rated below the 0 that c and d start on, but has played, so is second.
  assert.deepEqual(rows.map((r) => r.username), ["a", "b", "c", "d"]);
  assert.ok(rows[1].rating < rows[2].rating);
});
