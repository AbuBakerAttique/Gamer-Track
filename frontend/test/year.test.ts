import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { GroupData, Match, Player, Session } from "../src/lib/game/types";
import { MIN_FOR_WIN_RATE, offerReview, reviewYear, yearInReview } from "../src/lib/game/year";
import { YEAR_CARD_AWARDS, cardSummary, yearCard } from "../src/lib/game/cards";
import { parseShareRequest } from "../src/lib/server/share";
import { match, one, session } from "./helpers";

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

const group = (matches: Match[], extra: Partial<GroupData> = {}): GroupData => ({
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
  sessions: [],
  matches,
  joinRequests: [],
  games: [],
  cardResults: [],
  ...extra,
});

const award = (data: GroupData, id: string) => yearInReview(data, 2026).awards.find((a) => a.id === id);
const at = (playedAt: string) => ({ playedAt });

describe("year in review", () => {
  test("counts the year's matches and goals, month by month, and leaves out disputed ones and other years", () => {
    const review = yearInReview(
      group([
        one("a", "b", 3, 1, at("2026-03-05T20:00:00Z")),
        one("a", "c", 2, 2, at("2026-03-06T20:00:00Z")),
        match(["a", "b"], ["c", "d"], 1, 0, at("2026-11-20T20:00:00Z")),
        one("b", "c", 9, 0, { ...at("2026-11-21T20:00:00Z"), disputedAt: "2026-11-21T21:00:00Z" }),
        one("b", "c", 5, 0, at("2025-12-31T20:00:00Z")),
      ]),
      2026,
    );
    assert.equal(review.matches, 3);
    assert.equal(review.goals, 9);
    assert.equal(review.byMonth[2], 2);
    assert.equal(review.byMonth[10], 1);
    assert.equal(review.byMonth.reduce((x, y) => x + y), 3);
  });

  test("awards: top scorer and most wins share on a tie; the longest winning run; win rate needs enough matches", () => {
    const matches = [
      one("a", "b", 2, 0),
      one("a", "b", 1, 0),
      one("a", "c", 1, 0),
      one("c", "a", 1, 0),
      one("b", "c", 4, 0),
    ];
    const data = group(matches);
    assert.deepEqual(award(data, "scorer"), { id: "scorer", title: "Top scorer", playerIds: ["a", "b"], value: "4 goals", detail: undefined });
    assert.deepEqual(award(data, "wins")!.playerIds, ["a"]);
    assert.equal(award(data, "wins")!.detail, "in 4 matches");
    assert.deepEqual(award(data, "streak")!.playerIds, ["a"]);
    assert.equal(award(data, "streak")!.value, "3 in a row");
    // Nobody has played enough for the win rate yet.
    assert.equal(award(data, "rate"), undefined);
    const many = Array.from({ length: MIN_FOR_WIN_RATE }, (_, i) => one("d", "b", i % 2 ? 1 : 2, 0));
    assert.deepEqual(award(group([...matches, ...many]), "rate"), { id: "rate", title: "Best win rate", playerIds: ["d"], value: "100%", detail: `at least ${MIN_FOR_WIN_RATE} matches` });
  });

  test("the rivalry is the pair who met most; each player's most played opponent and best win", () => {
    const review = yearInReview(
      group([one("a", "b", 1, 0), one("b", "a", 2, 1), one("a", "b", 0, 0), one("a", "c", 5, 0), one("d", "c", 1, 0)]),
      2026,
    );
    assert.deepEqual(review.rivalry, { a: "a", b: "b", played: 3, winsA: 1, winsB: 1, draws: 1, goalsA: 2, goalsB: 2 });
    const a = review.players.find((p) => p.playerId === "a")!;
    assert.deepEqual(a.mostPlayed, { opponent: "b", played: 3, won: 1, lost: 1 });
    assert.equal(a.bestWin?.goalsA, 5);
    assert.deepEqual([a.played, a.won, a.drawn, a.lost, a.goalsFor, a.goalsAgainst], [4, 2, 1, 1, 7, 2]);
    assert.equal(review.moments[0].title, "Biggest win");
    assert.equal(review.moments[0].match.goalsA, 5);
  });

  test("game nights, the busiest night, card game champions and Chain Five wins", () => {
    const nights: Session[] = [
      session("winner", ["a", "b", "c"], 1, { id: "n1", startedAt: "2026-06-01T18:00:00Z" }),
      session("winner", ["a", "b"], 1, { id: "n2", startedAt: "2026-06-08T18:00:00Z" }),
    ];
    const data = group([one("a", "b", 1, 0, { sessionId: "n1" }), one("a", "c", 1, 0, { sessionId: "n1" }), one("b", "c", 1, 0, { sessionId: "n2" })], {
      sessions: nights,
      games: [
        { id: "uno", groupId: "g", name: "UNO", format: "ffa", archivedAt: null, createdAt: "" },
        { id: "spades", groupId: "g", name: "Spades", format: "teams", archivedAt: null, createdAt: "" },
      ],
      cardResults: [
        { id: "r1", groupId: "g", gameId: "uno", sessionId: null, placings: ["c", "a", "b"], playedAt: "2026-06-01T19:00:00Z", createdBy: null, updatedAt: "" },
        { id: "r2", groupId: "g", gameId: "uno", sessionId: null, placings: ["c", "b"], playedAt: "2026-06-02T19:00:00Z", createdBy: null, updatedAt: "" },
        { id: "r3", groupId: "g", gameId: "spades", sessionId: null, placings: ["a", "d", "b", "c"], playedAt: "2026-06-03T19:00:00Z", createdBy: null, updatedAt: "" },
      ],
      chainResults: [{ id: "x", seats: ["u-a", "u-b", "u-c", "u-d"], teams: 2, lines: [], winner: 1, finishedAt: "2026-07-01T20:00:00Z" }],
    });
    const review = yearInReview(data, 2026);
    assert.equal(review.nights, 2);
    assert.deepEqual(review.busiestNight, { date: "2026-06-01T18:00:00Z", matches: 2 });
    assert.deepEqual(award(data, "regular")!.playerIds, ["a", "b"]);
    assert.deepEqual(
      review.cardChampions.map((c) => [c.game.name, c.playerIds, c.wins, c.played]),
      [
        ["UNO", ["c"], 2, 2],
        ["Spades", ["a", "d"], 1, 1],
      ],
    );
    assert.deepEqual(award(data, "cards")!.playerIds, ["c"]);
    // Seats 1 and 3 are team 1, the winner: b and d.
    assert.deepEqual(award(data, "chain")!.playerIds, ["b", "d"]);
    assert.equal(review.chainGames, 1);
  });

  test("offered in December and January, for the year with matches", () => {
    const data = group([one("a", "b", 1, 0, at("2026-05-01T20:00:00Z"))]);
    assert.equal(reviewYear("2026-12-31T12:00:00Z"), 2026);
    assert.equal(reviewYear("2027-01-15T12:00:00Z"), 2026);
    assert.equal(offerReview(data, "2026-12-31T12:00:00Z"), 2026);
    assert.equal(offerReview(data, "2027-01-31T12:00:00Z"), 2026);
    assert.equal(offerReview(data, "2027-02-01T12:00:00Z"), null);
    assert.equal(offerReview(data, "2026-11-30T12:00:00Z"), null);
    assert.equal(offerReview(group([]), "2026-12-31T12:00:00Z"), null);
  });
});

describe("year card", () => {
  test("carries the totals, the first awards with names and the rivalry, and fits the share size limit", () => {
    const ms = [
      one("a", "b", 3, 1, at("2026-03-05T20:00:00Z")),
      one("b", "a", 2, 1, at("2026-04-05T20:00:00Z")),
      one("a", "b", 4, 0, at("2026-05-05T20:00:00Z")),
      match(["a", "c"], ["b", "d"], 1, 1, at("2026-06-05T20:00:00Z")),
    ];
    const card = yearCard(group(ms), 2026)!;
    assert.equal(card.kind, "year");
    assert.deepEqual([card.matches, card.goals, card.players], [4, 13, 4]);
    assert.equal(card.awards.length, YEAR_CARD_AWARDS);
    assert.deepEqual(card.awards[0], { id: "scorer", title: "Top scorer", names: "A", value: "9 goals" });
    assert.deepEqual(card.rivalry, { a: "A", b: "B", played: 3, winsA: 2, winsB: 1, draws: 0 });
    assert.equal(cardSummary({ card, groupName: "Hostel 4B" }), "Hostel 4B: 2026 in review");
    // create_share refuses cards over 8000 bytes.
    assert.ok(JSON.stringify(card).length < 8000);
  });

  test("ties name everyone, and a year with nothing played has no card", () => {
    const card = yearCard(group([one("a", "b", 2, 2, at("2026-03-05T20:00:00Z"))]), 2026)!;
    assert.equal(card.awards[0].names, "A & B");
    assert.equal(card.rivalry, null);
    assert.equal(yearCard(group([one("a", "b", 2, 2, at("2026-03-05T20:00:00Z"))]), 2025), null);
  });

  test("the share request for a year is checked before it reaches the database", () => {
    const groupId = "11111111-2222-4333-8444-555555555555";
    assert.deepEqual(parseShareRequest({ kind: "year", groupId, year: 2026 }), { kind: "year", groupId, year: 2026 });
    for (const year of ["2026", 2026.5, 1999, 2101, null]) assert.throws(() => parseShareRequest({ kind: "year", groupId, year }));
    assert.throws(() => parseShareRequest({ kind: "year", groupId: "nope", year: 2026 }));
  });
});
