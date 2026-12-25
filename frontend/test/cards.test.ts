import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { publicGroupData, publicName, recapCard, resultCard, seasonCard, seasonsPlayed, cardSummary } from "../src/lib/game/cards";
import type { GroupData, Match, Player, Session } from "../src/lib/game/types";
import { Stats } from "../src/lib/game/views";
import { match, one } from "./helpers";

const player = (id: string, name = id.toUpperCase()): Player => ({
  id,
  groupId: "g",
  name,
  userId: null,
  role: "member",
  removedAt: null,
  createdAt: "2026-01-01T00:00:00Z",
  publicAgreed: false,
  readyUntil: null,
});

const night = (id: string, extra: Partial<Session> = {}): Session => ({
  id,
  groupId: "g",
  mode: "winner",
  size: 1,
  present: [],
  skipped: [],
  arrivals: {},
  startedAt: "2026-12-01T17:00:00Z",
  endedAt: "2026-12-01T23:00:00Z",
  ...extra,
});

const group = (matches: Match[], sessions: Session[] = [night("s")], ids = ["a", "b", "c", "d"]): GroupData => ({
  group: {
    id: "g",
    name: "Hostel 4B",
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
  players: ids.map((id) => player(id)),
  sessions,
  matches,
  joinRequests: [],
  games: [],
  cardResults: [],
});

describe("result card", () => {
  test("score, rating changes and new ratings from the season table (5-2: +35 for the winner, 0 for the loser)", () => {
    const m = one("a", "b", 5, 2);
    const card = resultCard(group([m]), m.id)!;
    assert.equal(card.goalsA, 5);
    assert.equal(card.goalsB, 2);
    assert.equal(card.change, 35);
    assert.equal(card.changeB, 0);
    assert.deepEqual(card.sideA, [{ name: "A", rating: 35 }]);
    assert.deepEqual(card.sideB, [{ name: "B", rating: 0 }]);
    assert.ok(card.callouts.includes("A earned First Win"), card.callouts.join("; "));
    assert.equal(cardSummary({ card, groupName: "Hostel 4B" }), "A 5-2 B · Hostel 4B");
  });

  test("a card for an older match shows that moment, not today", () => {
    const first = one("a", "b", 1, 0);
    const later = one("b", "a", 3, 0);
    const card = resultCard(group([first, later]), first.id)!;
    assert.equal(card.sideA[0].rating, 15);
  });

  test("a streak of 3 or more shows by the name", () => {
    const ms = [one("a", "b", 1, 0), one("a", "c", 1, 0), one("a", "d", 1, 0)];
    const card = resultCard(group(ms), ms[2].id)!;
    assert.equal(card.sideA[0].streak, "3 wins in a row");
    assert.equal(card.sideB[0].streak, undefined);
  });

  test("calls out the streak ender of a streak of 5 or more", () => {
    const ms = [one("a", "b", 1, 0), one("a", "c", 1, 0), one("a", "d", 1, 0), one("a", "b", 1, 0), one("a", "c", 1, 0), one("d", "a", 2, 1)];
    const card = resultCard(group(ms), ms[5].id)!;
    assert.ok(card.callouts.includes("D ended A's 5-match win streak"), card.callouts.join("; "));
    assert.ok(card.callouts.some((c) => c.startsWith("D earned Streak Ender")), card.callouts.join("; "));
  });

  test("2v2: both teammates show the same change", () => {
    const m = match(["a", "b"], ["c", "d"], 2, 1);
    const card = resultCard(group([m]), m.id)!;
    assert.equal(card.size, "2v2");
    assert.deepEqual(card.sideA.map((p) => p.rating), [20, 20]);
    assert.deepEqual(card.sideB.map((p) => p.rating), [-5, -5]);
  });

  test("an unknown match has no card", () => {
    assert.equal(resultCard(group([]), "nope"), null);
  });
});

describe("session recap", () => {
  test("results, table movement and streaks for the night", () => {
    const earlier = [one("c", "d", 1, 0, { sessionId: "old" }), one("c", "d", 1, 0, { sessionId: "old" }), one("c", "a", 1, 0, { sessionId: "old" })];
    const tonight = [one("a", "b", 2, 0), one("a", "c", 1, 0), one("a", "d", 3, 1)];
    const data = group([...earlier, ...tonight], [night("old"), night("s")]);
    const card = recapCard(data, "s")!;
    assert.equal(card.matches, 3);
    assert.deepEqual(card.results[0], { a: "A", b: "B", goalsA: 2, goalsB: 0 });
    const table = card.movement.find((t) => t.size === "1v1")!;
    const a = table.rows.find((r) => r.name === "A")!;
    // A had 1 match before tonight (unranked) and 4 after (ranked first).
    assert.equal(a.was, null);
    assert.equal(a.rank, 1);
    assert.ok(a.change > 0);
    assert.equal(table.rows[0].name, "A");
    assert.deepEqual(table.rows.map((r) => r.name).sort(), ["A", "B", "C", "D"]);
    assert.ok(card.callouts.includes("A: 3 wins in a row"), card.callouts.join("; "));
  });

  test("a night with no matches has an empty recap", () => {
    const card = recapCard(group([]), "s")!;
    assert.equal(card.matches, 0);
    assert.deepEqual(card.results, []);
  });
});

describe("season card", () => {
  const nov = (m: Match) => ({ ...m, playedAt: m.playedAt.replace("2026-12", "2026-11") });

  test("best win is against the highest-rated opponent; rival is the opponent played most", () => {
    const ms = [
      // C gets strong first, so beating C later is A's best win.
      one("c", "d", 3, 0),
      one("c", "b", 3, 0),
      one("a", "b", 5, 0), // biggest margin, weaker opponent
      one("a", "c", 1, 0), // C rated highest when beaten
      one("a", "b", 0, 1),
      one("a", "b", 1, 1),
    ].map(nov);
    const card = seasonCard(group(ms), "2026-11", "a")!;
    const t = card.tables[0];
    assert.equal(t.size, "1v1");
    assert.deepEqual([t.played, t.won, t.drawn, t.lost], [4, 2, 1, 1]);
    assert.equal(t.bestWin!.opponents, "C");
    assert.equal(t.bestWin!.score, "1-0");
    assert.deepEqual(t.rival, { name: "B", played: 3, won: 1, drawn: 1, lost: 1 });
  });

  test("rival ties go to the closest head-to-head", () => {
    const ms = [one("a", "b", 1, 0), one("a", "b", 1, 0), one("a", "c", 1, 0), one("c", "a", 1, 0)].map(nov);
    assert.equal(seasonCard(group(ms), "2026-11", "a")!.tables[0].rival!.name, "C");
  });

  test("the champion is marked, and only finished months a player played in have cards", () => {
    const ms = [one("a", "b", 1, 0), one("a", "b", 1, 0), one("a", "b", 1, 0)].map(nov);
    const data = group([...ms, one("a", "b", 1, 0)]);
    const card = seasonCard(data, "2026-11", "a")!;
    assert.equal(card.tables[0].champion, true);
    assert.equal(card.tables[0].rank, 1);
    assert.deepEqual(seasonsPlayed(data, "a", "2026-12-20T00:00:00Z"), ["2026-11"]);
    assert.deepEqual(seasonsPlayed(data, "c", "2026-12-20T00:00:00Z"), []);
    assert.equal(seasonCard(data, "2026-11", "c"), null);
  });
});

describe("public page", () => {
  test("visitors see @usernames, numbered guests and no former players in the table", () => {
    const pub = {
      id: "g",
      name: "Hostel 4B",
      players: [
        { id: "a", username: "ali", guest: null, removed: false },
        { id: "b", username: null, guest: 1, removed: false },
        { id: "c", username: null, guest: 2, removed: false },
        { id: "d", username: null, guest: null, removed: true },
      ],
      matches: [one("a", "b", 2, 1), one("a", "d", 1, 0), one("c", "a", 1, 1)].map((m) => ({
        id: m.id,
        sideA: m.sideA,
        sideB: m.sideB,
        goalsA: m.goalsA,
        goalsB: m.goalsB,
        halfLength: m.halfLength,
        penaltyWinner: m.penaltyWinner,
        playedAt: m.playedAt,
      })),
    };
    assert.deepEqual(pub.players.map(publicName), ["@ali", "Guest 1", "Guest 2", "Former player"]);
    const data = publicGroupData(pub);
    const stats = new Stats(data, "2026-12-20T00:00:00Z");
    const table = stats.tables(stats.season)["1v1"];
    const listed = [...table.ranked, ...table.unranked].map((r) => r.playerId).sort();
    assert.deepEqual(listed, ["a", "b", "c"]);
    assert.equal(table.ranked[0].playerId, "a");
  });
});
