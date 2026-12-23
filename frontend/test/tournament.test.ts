import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { bracket, justWon, openTournament, roundName, roundsFor, seedOrder, seedPlayers, winnerOf, type Tournament } from "../src/lib/game/tournament";
import type { Match } from "../src/lib/game/types";
import { one } from "./helpers";

const tournament = (seeds: string[], played: [number, number, Match][] = [], extra: Partial<Tournament> = {}): Tournament => ({
  id: "t",
  groupId: "g",
  name: "Cup",
  seeds,
  halfLength: 4,
  createdAt: "2026-12-01T18:00:00Z",
  endedAt: null,
  cancelledAt: null,
  slots: played.map(([round, pos, m]) => ({ matchId: m.id, round, pos })),
  ...extra,
});
const of = (t: Tournament, played: [number, number, Match][]) => bracket(t, played.map(([, , m]) => m));

describe("tournament night", () => {
  test("rounds, round names and seed order", () => {
    assert.deepEqual([2, 3, 4, 5, 8, 9, 16, 32].map(roundsFor), [1, 2, 2, 3, 3, 4, 4, 5]);
    assert.deepEqual([0, 1, 2, 3, 4].map((r) => roundName(r, 5)), ["Round of 32", "Round of 16", "Quarter-final", "Semi-final", "Final"]);
    assert.deepEqual(seedOrder(4), [1, 4, 2, 3]);
    assert.deepEqual(seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  });

  test("the winner: on goals, or on penalties when level", () => {
    assert.equal(winnerOf(one("a", "b", 2, 1)), "a");
    assert.equal(winnerOf(one("a", "b", 0, 3)), "b");
    assert.equal(winnerOf(one("a", "b", 1, 1, { penaltyWinner: "b" })), "b");
    assert.equal(winnerOf(one("a", "b", 1, 1)), null);
  });

  test("4 players: 1 v 4 and 2 v 3, then the final; nothing more once it is played", () => {
    const t = tournament(["p1", "p2", "p3", "p4"]);
    let b = of(t, []);
    assert.equal(b.rounds.length, 2);
    assert.deepEqual(
      b.rounds[0].map((m) => [m.a, m.b]),
      [
        ["p1", "p4"],
        ["p2", "p3"],
      ],
    );
    assert.deepEqual([b.next?.round, b.next?.pos], [0, 0]);
    assert.deepEqual([b.rounds[1][0].a, b.rounds[1][0].b], [null, null], "final not decided yet");

    const semi1 = one("p1", "p4", 0, 2);
    const semi2 = one("p2", "p3", 1, 1, { penaltyWinner: "a" });
    const played: [number, number, Match][] = [
      [0, 0, semi1],
      [0, 1, semi2],
    ];
    b = of(tournament(t.seeds, played), played);
    assert.deepEqual([b.rounds[1][0].a, b.rounds[1][0].b], ["p4", "p2"], "the winners meet in the final");
    assert.deepEqual([b.next?.round, b.next?.pos], [1, 0]);

    const final = one("p4", "p2", 3, 2);
    const all: [number, number, Match][] = [...played, [1, 0, final]];
    b = of(tournament(t.seeds, all, { endedAt: "2026-12-01T21:00:00Z" }), all);
    assert.equal(b.champion, "p4");
    assert.equal(b.next, null);
  });

  test("5 players: the top 3 seeds get byes into the semi-finals", () => {
    const b = of(tournament(["p1", "p2", "p3", "p4", "p5"]), []);
    assert.equal(b.rounds.length, 3);
    const first = b.rounds[0];
    assert.deepEqual(
      first.filter((m) => m.bye).map((m) => m.winner),
      ["p1", "p2", "p3"],
    );
    assert.deepEqual(
      first.filter((m) => !m.bye).map((m) => [m.a, m.b]),
      [["p4", "p5"]],
    );
    assert.deepEqual([b.next?.a, b.next?.b], ["p4", "p5"], "the only real first-round match is next");
    assert.deepEqual([b.rounds[1][1].a, b.rounds[1][1].b], ["p2", "p3"], "two byes meet in round two, and can play already");
  });

  test("a cancelled tournament has nothing next", () => {
    assert.equal(of(tournament(["a", "b", "c"], [], { cancelledAt: "2026-12-01T19:00:00Z" }), []).next, null);
  });

  test("the open one, and a champion worth a banner for 12 hours", () => {
    const done = tournament(["a", "b"], [], { id: "old", endedAt: "2026-12-01T21:00:00Z" });
    const open = tournament(["a", "b"], [], { id: "new" });
    assert.equal(openTournament([done, open])?.id, "new");
    assert.equal(openTournament([done]), null);
    assert.equal(justWon([done], "2026-12-02T08:00:00Z")?.id, "old");
    assert.equal(justWon([done], "2026-12-02T10:00:00Z"), null);
    assert.equal(justWon([{ ...done, cancelledAt: "2026-12-01T21:00:00Z" }], "2026-12-01T22:00:00Z"), null);
  });

  test("seeding by rating, best first, or a random draw of the same players", () => {
    const rating: Record<string, number> = { a: 990, b: 1040, c: 1000, d: 1040 };
    assert.deepEqual(seedPlayers(["a", "b", "c", "d"], "rating", (id) => rating[id]), ["b", "d", "c", "a"]);
    const drawn = seedPlayers(["a", "b", "c", "d"], "random", () => 0, () => 0.5);
    assert.deepEqual([...drawn].sort(), ["a", "b", "c", "d"]);
  });
});
