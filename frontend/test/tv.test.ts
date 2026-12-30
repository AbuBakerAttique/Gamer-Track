import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { ChainGame } from "../src/lib/game/chain";
import {
  chainMoment,
  chainScore,
  freshResult,
  tvBoard,
  tvChain,
  TV_RESULTS,
} from "../src/lib/game/tv";
import type {
  GroupData,
  Match,
  MatchView,
  Player,
  Session,
} from "../src/lib/game/types";
import { groupView } from "../src/lib/game/views";
import { one, session } from "./helpers";

const player = (id: string): Player => ({
  id,
  groupId: "g",
  name: id.toUpperCase(),
  userId: `u-${id}`,
  role: "admin",
  removedAt: null,
  createdAt: "2026-01-01T00:00:00Z",
  publicAgreed: false,
  readyUntil: null,
});

const group = (matches: Match[], sessions: Session[] = []): GroupData => ({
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
  players: ["a", "b", "c", "d"].map(player),
  sessions,
  matches,
  joinRequests: [],
  games: [],
  cardResults: [],
});

const NOW = "2026-12-01T22:00:00.000Z";
const board = (data: GroupData) =>
  tvBoard(groupView(data, "u-a", new Map(), NOW));

describe("TV mode", () => {
  test("with no session: no game on, the group's last results and the 1v1 table", () => {
    const old = one("a", "b", 2, 0, { sessionId: null });
    const b = board(group([old]));
    assert.equal(b.state, "noSession");
    assert.equal(b.mode, null);
    assert.equal(b.nowPlaying, null);
    assert.deepEqual(b.queue, []);
    assert.deepEqual(
      b.results.map((m) => m.id),
      [old.id],
    );
    // One match each, so no places yet. By rating: a won (above 0), b lost (below 0), so b is last.
    assert.deepEqual(b.table[0].playerId, "a");
    assert.equal(b.table[0].rank, null);
    assert.equal(b.table.at(-1)!.playerId, "b");
    assert.ok(b.table.at(-1)!.rating < 0);
  });

  test("winner stays on: the match on now, the winner's run, the queue and tonight's results", () => {
    const s = session("winner", ["a", "b", "c", "d"]);
    const earlier = one("c", "d", 1, 1, { sessionId: null });
    const tonight = [one("a", "b", 2, 0), one("a", "c", 3, 1)];
    const b = board(group([earlier, ...tonight], [s]));
    assert.equal(b.state, "playing");
    assert.equal(b.mode, "Winner stays on · 1v1");
    assert.deepEqual(b.nowPlaying!.sideA, ["a"], "the winner stays on");
    assert.equal(b.winStreak, 2);
    assert.ok(b.queue.length > 0);
    assert.ok(
      !b.queue.some((w) =>
        [...b.nowPlaying!.sideA, ...b.nowPlaying!.sideB].includes(w.playerId),
      ),
      "players on now are not in the queue",
    );
    assert.deepEqual(
      b.results.map((m) => m.id),
      [tonight[1].id, tonight[0].id],
      "tonight only, newest first",
    );
  });

  test("not enough players, and the number of results shown", () => {
    const s = session("fair", ["a"]);
    const many = Array.from({ length: TV_RESULTS + 3 }, () =>
      one("a", "b", 1, 0),
    );
    const b = board(group(many, [s]));
    assert.equal(b.state, "needPlayers");
    assert.equal(b.results.length, TV_RESULTS);
  });

  test("a full-time flash only for a newer result, never on first load", () => {
    const view = (id: string, playedAt: string) =>
      ({ ...one("a", "b", 1, 0), id, playedAt, change: 0, changeB: 0 }) as MatchView;
    const first = view("1", "2026-12-01T20:00:00Z");
    const second = view("2", "2026-12-01T20:10:00Z");
    assert.equal(freshResult(undefined, first), null, "first load");
    assert.equal(freshResult(first, first), null);
    assert.equal(freshResult(first, second), second);
    assert.equal(freshResult(second, first), null, "the newest was deleted");
  });
});

describe("TV mode: Chain Five", () => {
  const game = (over: Partial<ChainGame> = {}): ChainGame => ({
    id: "c1",
    groupId: "g",
    createdBy: "u-a",
    status: "playing",
    teams: 2,
    seats: ["u-a", "u-b"],
    turn: 0,
    board: Array(100).fill(""),
    locked: [],
    lines: [],
    discards: {},
    deckLeft: 90,
    winner: null,
    lastMove: null,
    deadUsed: false,
    createdAt: "2026-12-25T20:00:00Z",
    finishedAt: null,
    turnLimit: null,
    turnStartedAt: "2026-12-25T20:00:00Z",
    ...over,
  });
  const line = (team: number) => ({ team, cells: [1, 2, 3, 4, 5] });

  test("shows only a game being played", () => {
    assert.equal(tvChain(null), null);
    assert.equal(tvChain(undefined), null);
    assert.equal(tvChain({ game: game({ status: "lobby" }), hand: [] }), null);
    assert.equal(tvChain({ game: game({ status: "done" }), hand: [] }), null);
    assert.equal(tvChain({ game: game(), hand: [] })?.id, "c1");
  });

  test("the score is lines per team", () => {
    assert.deepEqual(chainScore(game({ lines: [line(1)] })), [0, 1]);
    assert.deepEqual(
      chainScore(
        game({ teams: 3, seats: ["a", "b", "c"], lines: [line(2), line(0)] }),
      ),
      [1, 0, 1],
    );
  });

  test("a new line or a win is a moment, nothing else is", () => {
    assert.deepEqual(chainMoment(game(), game({ lines: [line(1)] })), {
      kind: "line",
      team: 1,
    });
    assert.deepEqual(
      chainMoment(
        game({ lines: [line(1)] }),
        game({ status: "done", winner: 1, lines: [line(1), line(1)] }),
      ),
      { kind: "win", team: 1 },
    );
    assert.equal(chainMoment(game(), game({ turn: 1 })), null);
    assert.equal(chainMoment(undefined, game({ lines: [line(0)] })), null);
    assert.equal(
      chainMoment(game({ id: "old" }), game({ lines: [line(0)] })),
      null,
    );
  });
});
