import assert from "node:assert/strict";
import { test } from "node:test";
import { rankings } from "../src/lib/game/rankings";
import { ids, next, one, session } from "./helpers";

const players = ["a", "b", "c", "d"].map((id) => ({ id, name: id }));

test("rating is zero sum and goal points follow the plan", () => {
  const rows = rankings(players, [one("a", "b", 5, 2)], 1);
  const row = (id: string) => rows.find((r) => r.playerId === id)!;
  assert.equal(row("a").rating, 1024);
  assert.equal(row("b").rating, 976);
  assert.equal(row("a").goalPoints, 8);
  assert.equal(row("b").goalPoints, 2);
});

test("goals are adjusted for half length", () => {
  const rows = rankings(players, [one("a", "b", 3, 0, { halfLength: 6 })], 1);
  assert.equal(rows[0].goalPoints, 5);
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
