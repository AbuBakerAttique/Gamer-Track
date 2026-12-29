import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { BOARD, CORNERS, HAND_SIZE, PLAYER_COUNTS, RANKS, SIZE, SUITS, chainTable, gamePoints, isDead, isStuck, linesToWin, timeLeftLabel, turnDeadline, playableCells, teamOfSeat, teamOptions } from "../src/lib/game/chain";

const empty = () => Array<string>(SIZE * SIZE).fill("");
const cellsOf = (card: string) => BOARD.flatMap((c, i) => (c === card ? [i] : []));

describe("Chain Five board", () => {
  test("100 spaces: four free corners, and every card but the Jacks exactly twice", () => {
    assert.equal(BOARD.length, 100);
    for (const corner of CORNERS) assert.equal(BOARD[corner], "");
    for (const s of SUITS) for (const r of RANKS) assert.equal(cellsOf(r + s).length, 2, r + s);
    assert.equal(BOARD.filter((c) => c.startsWith("J")).length, 0);
  });

  test("a card's two spaces are far apart (at least four rows or columns)", () => {
    for (const s of SUITS)
      for (const r of RANKS) {
        const [a, b] = cellsOf(r + s);
        const apart = Math.max(Math.abs(Math.floor(a / SIZE) - Math.floor(b / SIZE)), Math.abs((a % SIZE) - (b % SIZE)));
        assert.ok(apart >= 4, `${r}${s}: ${a} and ${b}`);
      }
  });
});

describe("Chain Five moves", () => {
  test("a card goes on either of its open spaces; never a corner", () => {
    const board = empty();
    assert.deepEqual(playableCells("AS", board, 0, []), cellsOf("AS"));
    board[cellsOf("AS")[0]] = "1";
    assert.deepEqual(playableCells("AS", board, 0, []), [cellsOf("AS")[1]]);
  });

  test("two-eyed Jacks go on any open space; one-eyed Jacks take an opponent's chip not in a line", () => {
    const board = empty();
    assert.equal(playableCells("JD", board, 0, []).length, 96);
    board[11] = "0";
    board[12] = "1";
    board[13] = "1";
    assert.equal(playableCells("JC", board, 0, []).length, 93);
    assert.deepEqual(playableCells("JS", board, 0, [13]), [12]);
    assert.deepEqual(playableCells("JH", board, 1, []), [11]);
  });

  test("a card is dead once both its spaces are taken; Jacks never are", () => {
    const board = empty();
    const [a, b] = cellsOf("KD");
    board[a] = "0";
    assert.equal(isDead("KD", board), false);
    board[b] = "1";
    assert.equal(isDead("KD", board), true);
    assert.equal(isDead("JD", board), false);
  });
  test("turn timer: the deadline, and the time left in words", () => {
    assert.equal(turnDeadline({ turnLimit: null, turnStartedAt: "2026-12-29T10:00:00Z" }), null);
    assert.equal(turnDeadline({ turnLimit: 60, turnStartedAt: "2026-12-29T10:00:00Z" }), Date.parse("2026-12-29T11:00:00Z"));
    assert.equal(timeLeftLabel(30_000), "under a minute");
    assert.equal(timeLeftLabel(9 * 60_000 + 59_000), "9m");
    assert.equal(timeLeftLabel(2 * 3_600_000), "2h");
    assert.equal(timeLeftLabel(11 * 3_600_000 + 20 * 60_000), "11h 20m");
  });
  test("stuck: no card in the hand fits anywhere", () => {
    const board = empty();
    const [a, b] = cellsOf("KD");
    board[a] = "1";
    board[b] = "1";
    assert.equal(isStuck(["KD", "JS"], board, 0, [a, b]), true, "dead card, and the only chips are in a line");
    assert.equal(isStuck(["KD", "JS"], board, 0, []), false, "the one-eyed Jack can take a chip");
    assert.equal(isStuck(["KD", "QS"], board, 0, [a, b]), false);
  });
});

describe("Chain Five players", () => {
  test("up to three play alone; more split evenly into 2 or 3 teams", () => {
    assert.deepEqual(teamOptions(2), [2]);
    assert.deepEqual(teamOptions(3), [3]);
    assert.deepEqual(teamOptions(4), [2]);
    assert.deepEqual(teamOptions(6), [2, 3]);
    assert.deepEqual(teamOptions(9), [3]);
    assert.deepEqual(teamOptions(12), [2, 3]);
    assert.deepEqual(teamOptions(5), []);
    assert.deepEqual(teamOptions(1), []);
    for (const n of PLAYER_COUNTS) assert.ok(HAND_SIZE[n] > 0);
  });

  test("teams alternate round the table; two teams need two lines, three need one", () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5].map((s) => teamOfSeat(s, 3)), [0, 1, 2, 0, 1, 2]);
    assert.equal(linesToWin(2), 2);
    assert.equal(linesToWin(3), 1);
  });
});

test("points: 5 a line, +5 for the win, -5 for a loss, shared by the team, by month", () => {
  const line = (team: number) => ({ team, cells: [1, 2, 3, 4, 5] });
  // 4 players, 2 teams: seats a, c are team 0; b, d team 1. Team 0 wins with 2 lines, team 1 made 1.
  const won = { id: "g1", seats: ["a", "b", "c", "d"], teams: 2, lines: [line(0), line(1), line(0)], winner: 0, finishedAt: "2026-12-25T20:00:00Z" };
  assert.equal(gamePoints(won, 0), 15);
  assert.equal(gamePoints(won, 1), 0, "1 line, minus 5 for losing");
  // 3 on their own: b wins with its one line.
  const solo = { id: "g2", seats: ["a", "b", "e"], teams: 3, lines: [line(1)], winner: 1, finishedAt: "2027-01-02T20:00:00Z" };
  const all = chainTable([won, solo]);
  assert.deepEqual(
    all.map((r) => [r.userId, r.points, r.lines, r.wins, r.played]),
    [["c", 15, 2, 1, 1], ["a", 10, 2, 1, 2], ["b", 10, 2, 1, 2], ["d", 0, 1, 0, 1], ["e", -5, 0, 0, 1]],
  );
  assert.deepEqual(chainTable([won, solo], "2027-01").map((r) => [r.userId, r.points]), [["b", 10], ["a", -5], ["e", -5]]);
});
