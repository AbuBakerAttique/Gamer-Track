import assert from "node:assert/strict";
import { test } from "node:test";
import { oneList, rankings, replay, toTable } from "../src/lib/game/rankings";
import { ids, next, one, session } from "./helpers";

const players = ["a", "b", "c", "d"].map((id) => ({ id, name: id }));

test("rating: +5 a goal scored, +10 for a win, -10 for a loss; goal points follow the plan", () => {
  const rows = rankings(players, [one("a", "b", 5, 2)], 1);
  const row = (id: string) => rows.find((r) => r.playerId === id)!;
  // 5-2: the winner 5 x 5 + 10 = 35; the loser 2 x 5 - 10 = 0 (conceding costs nothing).
  assert.equal(row("a").rating, 35);
  assert.equal(row("b").rating, 0);
  assert.equal(row("a").goalPoints, 8);
  assert.equal(row("b").goalPoints, 2);
});

test("rating points depend only on the score, whatever the ratings", () => {
  // b is far ahead before the last match; the points for a 2-1 are the same as between equals.
  const ms = [one("b", "c", 6, 0), one("a", "b", 2, 1)];
  const rows = rankings(players, ms, 1);
  const row = (id: string) => rows.find((r) => r.playerId === id)!;
  assert.equal(row("a").rating, 2 * 5 + 10);
  assert.equal(row("b").rating, 6 * 5 + 10 + (1 * 5 - 10));
  assert.equal(row("c").rating, -10);
  assert.equal(rankings(players, [one("a", "b", 3, 3)], 1).find((r) => r.playerId === "a")!.rating, 15, "a draw is just the goals");
});

test("goals are adjusted for half length", () => {
  const rows = rankings(players, [one("a", "b", 3, 0, { halfLength: 6 })], 1);
  assert.equal(rows[0].goalPoints, 5);
});

test("penalty shootout: the winner gets 1 extra goal point; ratings stay a draw", () => {
  const rows = rankings(players, [one("a", "b", 2, 2, { penaltyWinner: "b" })], 1);
  const row = (id: string) => rows.find((r) => r.playerId === id)!;
  assert.equal(row("a").goalPoints, 3, "draw 1 + 2 goals");
  assert.equal(row("b").goalPoints, 4, "draw 1 + shootout 1 + 2 goals");
  assert.equal(row("a").rating, 10, "a draw: 2 goals x 5, no bonus");
  assert.equal(row("b").rating, 10);
  assert.equal(row("b").won, 0, "still a draw in the record");
  // A penalty winner on a match that was not level is ignored.
  const odd = rankings(players, [one("a", "b", 2, 1, { penaltyWinner: "b" })], 1);
  assert.equal(odd.find((r) => r.playerId === "b")!.goalPoints, 1);
});

test("fair rotation picks those who have not played", () => {
  const s = session("fair", ["a", "b", "c", "d"]);
  assert.deepEqual(ids(next(s, [one("a", "b", 1, 0)]).suggestion), ["c", "d"]);
});

test("winner stays on, then rests after three wins", () => {
  const s = session("winner", ["a", "b", "c", "d"]);
  const two = next(s, [one("a", "b", 1, 0), one("a", "c", 1, 0)]).suggestion!;
  assert.deepEqual(two.sideA, ["a"]);
  assert.deepEqual(two.sideB, ["d"]);
  const three = next(s, [one("a", "b", 1, 0), one("a", "c", 1, 0), one("a", "d", 1, 0)]).suggestion!;
  assert.ok(!ids(three).includes("a"));
});

test("one list, best first: a new player on 0 sits above a player below 0, and only 3+ matches get a place", () => {
  // a beats b three times (both ranked); c beats d once (unranked); e has not played.
  const matches = [one("a", "b", 2, 0), one("a", "b", 1, 0), one("a", "b", 3, 1), one("c", "d", 1, 0)].map((m, i) => ({
    ...m,
    id: `m${i}`,
    playedAt: new Date(Date.UTC(2026, 11, 24, 20, i)).toISOString(),
  }));
  const ids5 = ["a", "b", "c", "d", "e"];
  const table = toTable(replay(ids5, matches, 1).rows.values(), new Set(ids5));
  const list = oneList(table);
  assert.deepEqual(
    list.map((r) => [r.playerId, r.rank]),
    [
      ["a", 1],
      ["c", null],
      ["e", null],
      ["d", null],
      ["b", 2],
    ],
  );
  assert.equal(list.find((r) => r.playerId === "e")!.rating, 0);
});
