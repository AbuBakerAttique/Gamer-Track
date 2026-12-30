import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { globalHint } from "../src/lib/game/global-hint";
import type { GroupData, Match, Player, Profile } from "../src/lib/game/types";
import { one } from "./helpers";

const player = (id: string, userId: string | null): Player => ({
  id,
  groupId: "g",
  name: id.toUpperCase(),
  userId,
  role: "member",
  removedAt: null,
  createdAt: "2026-01-01T00:00:00Z",
  publicAgreed: false,
  readyUntil: null,
});
const profile = (id: string, publicProfile = true): Profile => ({ id, username: id.replace("u-", ""), displayName: "", createdAt: "2026-01-01T00:00:00Z", publicProfile });

const group = (matches: Match[]): GroupData => ({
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
  players: [player("a", "u-a"), player("b", "u-b"), player("c", "u-c"), player("guest", null)],
  sessions: [],
  matches,
  joinRequests: [],
  games: [],
  cardResults: [],
});

const NOW = "2026-12-10T20:00:00.000Z";
const everyone = new Map([profile("u-a"), profile("u-b"), profile("u-c")].map((p) => [p.id, p]));
const hint = (m: Match, profiles = everyone, viewer = "u-a", others: Match[] = []) => globalHint(m, group([...others, m]), profiles, viewer, NOW);

describe("global table hint", () => {
  test("only for the players in the match", () => {
    const m = one("a", "b", 2, 1, { playedAt: "2026-12-10T19:00:00Z", createdBy: "u-a" });
    assert.equal(hint(m, everyone, "u-c"), null);
  });

  test("waits for the opponent's confirmation, or 24 hours", () => {
    const m = one("a", "b", 2, 1, { playedAt: "2026-12-10T19:00:00Z", createdBy: "u-a" });
    assert.deepEqual(hint(m), { counts: "later", text: "Counts on the global table once @b confirms it, or by itself in 23 hours." });
    assert.equal(hint(m, everyone, "u-b")!.text, "Counts on the global table once you confirm it, or by itself in 23 hours.");
    assert.deepEqual(hint({ ...m, confirmedAt: "2026-12-10T19:30:00Z" }), { counts: "yes", text: "Counts on the global table." });
    assert.equal(hint({ ...m, playedAt: "2026-12-09T18:00:00Z" })!.counts, "yes", "after 24 hours");
  });

  test("never: 2v2, a guest, a private profile, a dispute", () => {
    const old = { playedAt: "2026-12-08T19:00:00Z" };
    assert.match(hint({ ...one("a", "b", 1, 0, old), sideA: ["a", "c"], sideB: ["b", "guest"] })!.text, /2v2/);
    assert.match(hint(one("a", "guest", 1, 0, old))!.text, /GUEST is a guest/);
    const mePrivate = new Map(everyone).set("u-a", profile("u-a", false));
    assert.match(hint(one("a", "b", 1, 0, old), mePrivate)!.text, /your profile is private/);
    const themPrivate = new Map(everyone).set("u-b", profile("u-b", false));
    assert.match(hint(one("a", "b", 1, 0, old), themPrivate)!.text, /@b keeps their profile private/);
    assert.match(hint(one("a", "b", 1, 0, { ...old, disputedAt: NOW }))!.text, /disputed/);
  });

  test("only the first 3 between the same two players each month", () => {
    const at = (day: number) => ({ playedAt: `2026-12-0${day}T19:00:00Z` });
    const three = [one("a", "b", 1, 0, at(1)), one("b", "a", 2, 2, at(2)), one("a", "b", 0, 1, at(3))];
    const fourth = one("a", "b", 3, 0, at(4));
    assert.equal(hint(fourth, everyone, "u-a", three)!.counts, "no");
    assert.match(hint(fourth, everyone, "u-a", three)!.text, /first 3 games between you and @b/);
    assert.equal(hint(three[2], everyone, "u-a", [three[0], three[1], fourth])!.counts, "yes", "the third still counts");
    assert.equal(hint(one("a", "c", 1, 0, at(4)), everyone, "u-a", three)!.counts, "yes", "another opponent");
  });
});
