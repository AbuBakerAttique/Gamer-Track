import assert from "node:assert/strict";
import { test } from "node:test";
import { suggest } from "../src/queue.js";
import { rankings } from "../src/rankings.js";
import type { Group, Match } from "../src/types.js";

const players = ["a", "b", "c", "d"].map((id) => ({ id, name: id }));
const match = (a: string, b: string, goalsA: number, goalsB: number, halfLength = 4): Match => ({
  id: `${a}${b}${goalsA}${goalsB}`, sideA: [a], sideB: [b], goalsA, goalsB, halfLength,
  clubA: "", clubB: "", playedAt: "", sessionId: "s",
});
const group = (mode: "fair" | "winner", matches: Match[]): Group => ({
  id: "g", name: "g", players, matches, session: { id: "s", present: ["a", "b", "c", "d"], mode, size: 1 },
});

test("rating is zero sum and goal points follow the plan", () => {
  const rows = rankings(players, [match("a", "b", 5, 2)], 1);
  const row = (id: string) => rows.find((r) => r.playerId === id)!;
  assert.equal(row("a").rating, 1024);
  assert.equal(row("b").rating, 976);
  assert.equal(row("a").goalPoints, 8);
  assert.equal(row("b").goalPoints, 2);
});

test("goals are adjusted for half length", () => {
  const rows = rankings(players, [match("a", "b", 3, 0, 6)], 1);
  assert.equal(rows[0].goalPoints, 5);
});

test("fair rotation picks those who have not played", () => {
  const next = suggest(group("fair", [match("a", "b", 1, 0)]))!;
  assert.deepEqual([...next.sideA, ...next.sideB], ["c", "d"]);
});

test("winner stays on, then rests after three wins", () => {
  const two = suggest(group("winner", [match("a", "b", 1, 0), match("a", "c", 1, 0)]))!;
  assert.deepEqual(two.sideA, ["a"]);
  assert.deepEqual(two.sideB, ["d"]);
  const three = suggest(group("winner", [match("a", "b", 1, 0), match("a", "c", 1, 0), match("a", "d", 1, 0)]))!;
  assert.ok(![...three.sideA, ...three.sideB].includes("a"));
});
