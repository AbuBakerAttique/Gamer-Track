import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Match } from "../src/lib/game/types";
import { withTeamsInOrder } from "../src/lib/game/queue";
import { ids, match, next, one, session } from "./helpers";

describe("fair rotation", () => {
  test("1v1: fewest matches first, then longest wait", () => {
    const s = session("fair", ["a", "b", "c", "d", "e"]);
    const played = [one("a", "b", 1, 0), one("c", "d", 2, 2)];
    const { suggestion, waiting } = next(s, played);
    // e has not played; the opponent is whoever of the rest has waited longest (a or b).
    assert.equal(suggestion!.sideA[0], "e");
    assert.ok(["a", "b"].includes(suggestion!.sideB[0]));
    assert.match(suggestion!.reason, /e has not played yet/);
    assert.equal(waiting.length, 3);
  });

  test("1v1: with the same matches and wait, the closest rating decides", () => {
    const s = session("fair", ["a", "b", "c"]);
    // a and b have played once; c has not. c goes first; a and b tie, so rating decides.
    const r = next(s, [one("a", "b", 3, 0)], { a: 1030, b: 970, c: 1025 }).suggestion!;
    assert.deepEqual(ids(r), ["c", "a"]);
  });

  test("1v1: four players rotate opponents instead of repeating the same pairs", () => {
    const s = session("fair", ["a", "b", "c", "d"]);
    const r = next(s, [one("a", "b", 1, 0), one("c", "d", 1, 0)]).suggestion!;
    assert.deepEqual(ids(r), ["a", "c"]);
  });

  test("2v2: the four who have played least, split by the smallest rating gap", () => {
    const s = session("fair", ["a", "b", "c", "d", "e"], 2);
    const r = next(s, [], { a: 1100, b: 1000, c: 1000, d: 900, e: 1000 }).suggestion!;
    // First four in order: a b c d. Best split: a+d (1000) v b+c (1000).
    assert.deepEqual([r.sideA.sort(), r.sideB.sort()].sort(), [["a", "d"], ["b", "c"]]);
    assert.deepEqual(r.teamRatings, [1000, 1000]);
  });
});

describe("winner stays on", () => {
  test("the win limit comes from the group setting", () => {
    const s = session("winner", ["a", "b", "c", "d"]);
    const two = [one("a", "b", 1, 0), one("a", "c", 1, 0)];
    assert.ok(!ids(next(s, two, {}, 2).suggestion).includes("a"), "limit 2: a sits out");
    assert.deepEqual(next(s, two, {}, 5).suggestion!.sideA, ["a"], "limit 5: a stays");
  });

  test("the loser goes to the back of the queue", () => {
    const s = session("winner", ["a", "b", "c", "d"]);
    const { suggestion, waiting } = next(s, [one("a", "b", 1, 0)]);
    assert.deepEqual(ids(suggestion), ["a", "c"]);
    assert.deepEqual(waiting.map((w) => w.playerId), ["d", "b"]);
  });

  test("a draw without penalties sends both to the back", () => {
    const s = session("winner", ["a", "b", "c", "d"]);
    const r = next(s, [one("a", "b", 1, 1)]).suggestion!;
    assert.deepEqual(ids(r), ["c", "d"]);
    assert.match(r.reason, /draw/);
  });

  test("a draw with a penalty winner keeps the penalty winner on", () => {
    const s = session("winner", ["a", "b", "c", "d"]);
    const r = next(s, [one("a", "b", 2, 2, { penaltyWinner: "b" })]).suggestion!;
    assert.deepEqual(r.sideA, ["b"]);
    assert.deepEqual(r.sideB, ["c"]);
    assert.match(r.reason, /penalties/);
  });

  test("2v2: the winning pair stays together and the same limit applies", () => {
    const s = session("winner", ["a", "b", "c", "d", "e", "f"], 2);
    const first = [match(["a", "b"], ["c", "d"], 2, 0)];
    const r = next(s, first).suggestion!;
    assert.deepEqual(r.sideA, ["a", "b"]);
    assert.deepEqual(r.sideB.sort(), ["e", "f"]);
    const three = [...first, match(["a", "b"], ["e", "f"], 1, 0), match(["a", "b"], ["c", "d"], 3, 1)];
    assert.ok(!ids(next(s, three).suggestion).some((id) => id === "a" || id === "b"), "pair sits out after 3 wins");
  });
});

describe("2v2 with only four players", () => {
  // The Sequence group: four players in 2v2 played the same two teams all night (owner, 25 December 2026).
  const teams = (r: { sideA: string[]; sideB: string[] }) =>
    [[...r.sideA].sort().join(""), [...r.sideB].sort().join("")].sort().join(" v ");
  for (const mode of ["winner", "fair"] as const) {
    test(`${mode}: partners change each match, through all three pairings`, () => {
      const s = session(mode, ["a", "b", "c", "d"], 2);
      const played: Match[] = [];
      const seen: string[] = [];
      for (let i = 0; i < 3; i++) {
        const r = next(s, played).suggestion!;
        seen.push(teams(r));
        played.push(match(r.sideA, r.sideB, 1, 0));
      }
      assert.equal(new Set(seen).size, 3, `teams repeated: ${seen.join(", ")}`);
    });
  }
  test("winner: the reason says why the winners do not stay together", () => {
    const s = session("winner", ["a", "b", "c", "d"], 2);
    assert.match(next(s, [match(["a", "b"], ["c", "d"], 2, 0)]).suggestion!.reason, /Only four are here, so partners change/);
  });
});

describe("round robin", () => {
  test("every pair of present players once, then it is done", () => {
    const s = session("round_robin", ["a", "b", "c"]);
    const played: Match[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < 3; i++) {
      const r = next(s, played).suggestion!;
      const key = ids(r).sort().join("");
      assert.ok(!seen.has(key), `pair ${key} suggested twice`);
      seen.add(key);
      played.push(one(r.sideA[0], r.sideB[0], 1, 0));
    }
    assert.deepEqual([...seen].sort(), ["ab", "ac", "bc"]);
    const end = next(s, played);
    assert.equal(end.suggestion, null);
    assert.equal(end.roundRobinDone, true);
  });

  test("prefers players who have played least", () => {
    const s = session("round_robin", ["a", "b", "c", "d"]);
    const r = next(s, [one("a", "b", 1, 0)]).suggestion!;
    assert.deepEqual(ids(r).sort(), ["c", "d"]);
  });
});

describe("skip, arrive and leave", () => {
  for (const size of [1, 2] as const) {
    test(`${size === 1 ? "1v1" : "2v2"}: skipped players sit out the next suggestion once`, () => {
      const present = size === 1 ? ["a", "b", "c", "d"] : ["a", "b", "c", "d", "e", "f"];
      const skipped = size === 1 ? ["a", "b"] : ["a", "b"];
      const r = next(session("fair", present, size, { skipped }), []).suggestion!;
      assert.ok(!ids(r).some((id) => skipped.includes(id)));
      assert.match(r.reason, /skipped/);
    });

    test(`${size === 1 ? "1v1" : "2v2"}: a skip is ignored when too few would be left`, () => {
      const present = size === 1 ? ["a", "b"] : ["a", "b", "c", "d"];
      const r = next(session("fair", present, size, { skipped: ["a"] }), []).suggestion!;
      assert.ok(ids(r).includes("a"));
    });

    test(`${size === 1 ? "1v1" : "2v2"}: a player who leaves is no longer suggested and the queue closes up`, () => {
      const present = size === 1 ? ["a", "b", "c", "d"] : ["a", "b", "c", "d", "e", "f"];
      const left = present.filter((id) => id !== "c");
      const { suggestion, waiting } = next(session("fair", left, size), []);
      assert.ok(!ids(suggestion).includes("c"));
      assert.ok(!waiting.some((w) => w.playerId === "c"));
      assert.equal(ids(suggestion).length + waiting.length, left.length);
    });
  }

  test("1v1 winner stays on: someone arriving mid-session joins the back of the queue", () => {
    const played = [one("a", "b", 1, 0), one("a", "c", 1, 0)];
    const s = session("winner", ["a", "b", "c", "d", "e"], 1, { arrivals: { a: 0, b: 0, c: 0, d: 0, e: 2 } });
    const { suggestion, waiting } = next(s, played);
    assert.deepEqual(ids(suggestion), ["a", "d"]);
    assert.deepEqual(waiting.map((w) => w.playerId), ["b", "c", "e"]);
  });

  test("1v1 fair rotation: someone arriving mid-session is next because they have played least", () => {
    const played = [one("a", "b", 1, 0), one("c", "d", 1, 0)];
    const s = session("fair", ["a", "b", "c", "d", "e"], 1, { arrivals: { a: 0, b: 0, c: 0, d: 0, e: 2 } });
    assert.equal(next(s, played).suggestion!.sideA[0], "e");
  });

  test("2v2 winner stays on: an arrival waits behind the players already in the queue", () => {
    const played = [match(["a", "b"], ["c", "d"], 1, 0)];
    const s = session("winner", ["a", "b", "c", "d", "e", "f", "g"], 2, {
      arrivals: { a: 0, b: 0, c: 0, d: 0, e: 0, f: 0, g: 1 },
    });
    const { suggestion, waiting } = next(s, played);
    assert.deepEqual(suggestion!.sideB.sort(), ["e", "f"]);
    assert.deepEqual(waiting.map((w) => w.playerId), ["c", "d", "g"]);
  });

  test("no suggestion with too few players present", () => {
    assert.equal(next(session("fair", ["a"]), []).suggestion, null);
    assert.equal(next(session("fair", ["a", "b", "c"], 2), []).suggestion, null);
  });
});

describe("2v2 teams chosen by an admin", () => {
  test("with four not sitting out, the teams follow the order of who is here", () => {
    // Uneven on purpose: the even split would be a+d v b+c.
    const present = withTeamsInOrder(["a", "b", "c", "d", "e", "f"], ["a", "b"], ["c", "d"]);
    const r = next(session("fair", present, 2, { skipped: ["e", "f"] }), [], { a: 1100, b: 1000, c: 1000, d: 900 }).suggestion!;
    assert.deepEqual([r.sideA, r.sideB], [["a", "b"], ["c", "d"]]);
  });

  test("the same in winner stays on, whoever won last", () => {
    const present = withTeamsInOrder(["a", "b", "c", "d", "e", "f"], ["a", "e"], ["c", "f"]);
    const played = [match(["a", "b"], ["c", "d"], 2, 0)];
    const r = next(session("winner", present, 2, { skipped: ["b", "d"] }), played).suggestion!;
    assert.deepEqual([r.sideA, r.sideB], [["a", "e"], ["c", "f"]]);
  });

  test("reordering keeps everyone else in place", () => {
    assert.deepEqual(withTeamsInOrder(["a", "b", "c", "d", "e", "f"], ["f", "b"], ["a", "d"]), ["f", "b", "c", "a", "e", "d"]);
  });
});

describe("round robin pair chosen by an admin", () => {
  test("a pair that has played already is kept, in the order of who is here", () => {
    const present = withTeamsInOrder(["a", "b", "c", "d"], ["b"], ["a"]);
    const r = next(session("round_robin", present, 1, { skipped: ["c", "d"] }), [one("a", "b", 1, 0)]).suggestion!;
    assert.deepEqual([r.sideA, r.sideB], [["b"], ["a"]]);
    assert.match(r.reason, /rematch/);
  });

  test("an ordinary skip still moves on to a pair that has not played", () => {
    const r = next(session("round_robin", ["a", "b", "c", "d"], 1, { skipped: ["a", "b"] }), [one("a", "b", 1, 0)]).suggestion!;
    assert.deepEqual(ids(r).sort(), ["c", "d"]);
  });
});

describe("random", () => {
  test("draws distinct players who are here, and every phone gets the same draw", () => {
    const s = session("random", ["a", "b", "c", "d", "e"]);
    const first = next(s, []).suggestion!;
    assert.equal(new Set(ids(first)).size, 2);
    assert.ok(ids(first).every((id) => s.present.includes(id)));
    assert.deepEqual(next(s, []).suggestion, first);
    assert.match(first.reason, /drawn at random from the 5 who are here/);
  });

  test("2v2: four different players in two teams", () => {
    const s = session("random", ["a", "b", "c", "d", "e", "f"], 2);
    const r = next(s, []).suggestion!;
    assert.equal(r.sideA.length, 2);
    assert.equal(r.sideB.length, 2);
    assert.equal(new Set(ids(r)).size, 4);
    assert.ok(r.teamRatings);
  });

  test("a skipped player sits out", () => {
    const s = session("random", ["a", "b", "c", "d"], 1, { skipped: ["a"] });
    for (let n = 0; n < 6; n++) {
      const played = Array.from({ length: n }, (_, i) => one("b", "c", i, 0, { sessionId: "s" }));
      assert.ok(!ids(next(s, played).suggestion).includes("a"));
    }
  });

  test("the same match is not drawn twice in a row while others could play", () => {
    const s = session("random", ["a", "b", "c"]);
    let played: Match[] = [];
    for (let n = 0; n < 12; n++) {
      const r = next(s, played).suggestion!;
      const last = played.at(-1);
      if (last) assert.notDeepEqual([...ids(r)].sort(), [...last.sideA, ...last.sideB].sort());
      played = [...played, one(r.sideA[0], r.sideB[0], 1, 0, { sessionId: "s", playedAt: new Date(Date.UTC(2026, 11, 24, 20, n)).toISOString(), id: `m${n}` })];
    }
  });

  test("over many matches, everyone gets drawn", () => {
    const s = session("random", ["a", "b", "c", "d", "e", "f"]);
    let played: Match[] = [];
    for (let n = 0; n < 30; n++) {
      const r = next(s, played).suggestion!;
      played = [...played, one(r.sideA[0], r.sideB[0], 1, 0, { sessionId: "s", playedAt: new Date(Date.UTC(2026, 11, 24, 20, n)).toISOString(), id: `m${n}` })];
    }
    const seen = new Set(played.flatMap((m) => [...m.sideA, ...m.sideB]));
    assert.equal(seen.size, 6);
  });
});
