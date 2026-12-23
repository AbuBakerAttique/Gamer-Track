import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { cardRecords, cardReplay, cardTable, describeResult, gamesWithTables, placesOf, type CardResult, type Game } from "../src/lib/game/card-games";

const uno: Game = { id: "uno", groupId: "g", name: "UNO", format: "ffa", archivedAt: null, createdAt: "2026-12-01T00:00:00Z" };
const rung: Game = { id: "rung", groupId: "g", name: "Rung", format: "teams", archivedAt: null, createdAt: "2026-12-01T00:00:00Z" };

let clock = Date.parse("2026-12-05T18:00:00Z");
let n = 0;
const result = (game: Game, placings: string[], playedAt = new Date((clock += 60_000)).toISOString()): CardResult => ({
  id: `r${n++}`,
  groupId: "g",
  gameId: game.id,
  sessionId: null,
  placings,
  playedAt,
  createdBy: null,
  updatedAt: "",
});
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

describe("everyone for themselves", () => {
  test("3 equal players: the winner gains 16, the middle stays, the last loses 16", () => {
    const r = result(uno, ["ali", "bilal", "hamza"]);
    const { rows, changes } = cardReplay(uno, [r]);
    near(rows.get("ali")!.rating, 1016);
    near(rows.get("bilal")!.rating, 1000);
    near(rows.get("hamza")!.rating, 984);
    near([...changes.get(r.id)!.values()].reduce((a, b) => a + b, 0), 0);
    assert.deepEqual(
      ["ali", "bilal", "hamza"].map((id) => [rows.get(id)!.wins, rows.get(id)!.placeTotal]),
      [[1, 1], [0, 2], [0, 3]],
    );
  });

  test("a big game moves a rating about as much as a 1v1: the winner of 8 equal players gains 16", () => {
    const players = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const { rows } = cardReplay(uno, [result(uno, players)]);
    near(rows.get("a")!.rating, 1016);
    near(rows.get("h")!.rating, 984);
  });

  test("beating a higher-rated player earns more than beating an equal one", () => {
    const history = [result(uno, ["ali", "bilal", "hamza"]), result(uno, ["ali", "bilal", "hamza"])];
    const upset = result(uno, ["hamza", "bilal", "ali"]);
    const change = cardReplay(uno, [...history, upset]).changes.get(upset.id)!;
    assert.ok(change.get("hamza")! > 16, `upset gave only ${change.get("hamza")}`);
  });

  test("results are replayed in time order, and other games are ignored", () => {
    const late = result(uno, ["bilal", "ali", "hamza"], "2026-12-06T20:00:00Z");
    const early = result(uno, ["ali", "bilal", "hamza"], "2026-12-06T19:00:00Z");
    const other = result(rung, ["ali", "bilal", "hamza", "saad"]);
    const a = cardReplay(uno, [late, early, other]).rows;
    const b = cardReplay(uno, [early, late]).rows;
    for (const id of ["ali", "bilal", "hamza"]) near(a.get(id)!.rating, b.get(id)!.rating);
    assert.equal(a.has("saad"), false);
  });
});

describe("2 vs 2", () => {
  test("equal pairs: winners gain 16 each, losers lose 16 each", () => {
    const { rows } = cardReplay(rung, [result(rung, ["ali", "bilal", "hamza", "saad"])]);
    assert.deepEqual(
      ["ali", "bilal", "hamza", "saad"].map((id) => Math.round(rows.get(id)!.rating)),
      [1016, 1016, 984, 984],
    );
    assert.deepEqual([rows.get("ali")!.wins, rows.get("hamza")!.wins], [1, 0]);
  });

  test("places and the result line", () => {
    assert.deepEqual([...placesOf("teams", ["a", "b", "c", "d"]).values()], [1, 1, 2, 2]);
    assert.equal(describeResult("teams", ["a", "b", "c", "d"], (id) => id.toUpperCase()), "A & B beat C & D");
    assert.equal(describeResult("ffa", ["a", "b", "c"], (id) => id.toUpperCase()), "1. A  2. B  3. C");
  });
});

describe("tables", () => {
  test("a place in the table after 3 games; this month only counts this month", () => {
    const results = [
      result(uno, ["ali", "bilal", "hamza"], "2026-11-30T20:00:00Z"),
      result(uno, ["ali", "bilal"], "2026-12-02T20:00:00Z"),
      result(uno, ["ali", "bilal"], "2026-12-03T20:00:00Z"),
      result(uno, ["bilal", "ali"], "2026-12-04T20:00:00Z"),
    ];
    const listed = ["ali", "bilal", "hamza", "zain"];
    const december = cardTable(uno, results, listed, "2026-12");
    assert.deepEqual(december.ranked.map((r) => r.playerId), ["ali", "bilal"]);
    assert.deepEqual(december.unranked.map((r) => [r.playerId, r.played]), [["hamza", 0], ["zain", 0]]);
    const allTime = cardTable(uno, results, listed);
    assert.equal(allTime.unranked.find((r) => r.playerId === "hamza")!.played, 1);
  });

  test("a player's records, and which games show a table", () => {
    const removed = { ...rung, archivedAt: "2026-12-10T00:00:00Z" };
    const results = [result(uno, ["ali", "bilal"]), result(uno, ["ali", "bilal"]), result(uno, ["ali", "bilal"])];
    const records = cardRecords([uno, removed], results, "ali");
    assert.deepEqual(records.map((r) => [r.game.id, r.row.played, r.rank]), [["uno", 3, 1]]);
    assert.deepEqual(gamesWithTables([uno, removed], results).map((g) => g.id), ["uno"]);
    assert.deepEqual(gamesWithTables([removed], [result(removed, ["a", "b", "c", "d"])]).map((g) => g.id), ["rung"]);
  });
});
