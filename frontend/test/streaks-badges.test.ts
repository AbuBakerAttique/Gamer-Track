import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { earnedBadges, titlesFor, TITLE_MIN } from "../src/lib/game/badges";
import { replay, toTable } from "../src/lib/game/rankings";
import { groupWeekly, longestWinStreak, streakSet, weekOf } from "../src/lib/game/streaks";
import type { Match, Session, Size } from "../src/lib/game/types";
import { match, one } from "./helpers";

const at = (iso: string) => ({ playedAt: iso });
const NOW = "2026-12-21T20:00:00Z";

describe("streaks", () => {
  test("win streak: wins in a row; a draw or a loss ends it", () => {
    const ms = [one("a", "b", 1, 0), one("a", "c", 2, 0), one("a", "b", 1, 1), one("a", "c", 1, 0), one("a", "b", 3, 0)];
    const s = streakSet(ms, "a", 1, NOW);
    assert.equal(s.win, 2);
    assert.equal(s.bestWin, 2);
    assert.equal(s.unbeaten, 5);
    assert.equal(s.bestUnbeaten, 5);
    const lost = streakSet([...ms, one("a", "b", 0, 1)], "a", 1, NOW);
    assert.equal(lost.win, 0);
    assert.equal(lost.unbeaten, 0);
    assert.equal(lost.bestUnbeaten, 5, "the best streak is kept");
  });

  test("1v1 and 2v2 streaks are counted separately", () => {
    const ms = [one("a", "b", 1, 0), match(["a", "c"], ["b", "d"], 0, 1), one("a", "b", 1, 0)];
    assert.equal(streakSet(ms, "a", 1, NOW).win, 2);
    assert.equal(streakSet(ms, "a", 2, NOW).win, 0);
  });

  test("weekly streak: weeks in a row with a match, still alive until this week ends", () => {
    // 21 Dec 2026 is a Monday. Weeks start on Monday (UTC).
    assert.equal(weekOf("2026-12-21T00:00:00Z") - weekOf("2026-12-20T23:59:59Z"), 1);
    const ms = [
      one("a", "b", 1, 0, at("2026-11-30T19:00:00Z")),
      one("a", "b", 1, 0, at("2026-12-08T19:00:00Z")),
      one("a", "b", 1, 0, at("2026-12-17T19:00:00Z")),
    ];
    assert.equal(streakSet(ms, "a", 1, NOW).weekly, 3, "last week counts while this week is not over");
    assert.equal(streakSet(ms, "a", 1, "2026-12-29T10:00:00Z").weekly, 0, "a missed week ends it");
    assert.equal(groupWeekly(ms, NOW), 3);
  });

  test("longest win streak of a season", () => {
    const ms = [one("a", "b", 1, 0), one("a", "c", 1, 0), one("a", "b", 1, 0), one("c", "a", 1, 0)];
    assert.deepEqual(longestWinStreak(ms, 1), { playerIds: ["a"], length: 3 });
  });
});

const titles = (ms: Match[], size: Size, players: string[], banter = false) => {
  const season = replay(players, ms, size);
  const listed = new Set(players);
  return titlesFor({ size, seasonMatches: ms, season, allMatches: ms, listed, ranked: toTable(season.rows.values(), listed).ranked, banterBadges: banter });
};
const holder = (ts: ReturnType<typeof titles>, name: string) => ts.find((t) => t.name === name)?.holders;

describe("titles", () => {
  test("champion, on fire, grinder and wooden spoon", () => {
    const ms = [one("a", "b", 2, 0), one("a", "c", 2, 0), one("a", "b", 2, 0), one("b", "c", 1, 0), one("c", "b", 1, 0)];
    const ts = titles(ms, 1, ["a", "b", "c"]);
    assert.deepEqual(holder(ts, "Champion"), ["a"]);
    assert.deepEqual(holder(ts, "On Fire"), ["a"]);
    assert.deepEqual(holder(ts, "Grinder"), ["b"], "b played 4, the most");
    assert.equal(holder(ts, "Wooden Spoon"), undefined, "off unless banter badges are on");
    assert.ok(holder(titles(ms, 1, ["a", "b", "c"], true), "Wooden Spoon"));
  });

  test("on fire needs 3 wins in a row", () => {
    assert.equal(holder(titles([one("a", "b", 1, 0), one("a", "b", 1, 0)], 1, ["a", "b"]), "On Fire"), undefined);
  });

  test(`golden boot and brick wall need ${TITLE_MIN} matches`, () => {
    const four = Array.from({ length: 4 }, () => one("a", "b", 5, 0));
    assert.equal(holder(titles(four, 1, ["a", "b"]), "Golden Boot"), undefined);
    const five = [...four, one("a", "b", 5, 0)];
    assert.deepEqual(holder(titles(five, 1, ["a", "b"]), "Golden Boot"), ["a"]);
    assert.deepEqual(holder(titles(five, 1, ["a", "b"]), "Brick Wall"), ["a"]);
  });

  test("giant killer: the win against the biggest rating lead", () => {
    const ms = [one("a", "b", 3, 0), one("a", "c", 3, 0), one("a", "b", 3, 0), one("c", "a", 1, 0)];
    assert.deepEqual(holder(titles(ms, 1, ["a", "b", "c"]), "Giant Killer"), ["c"]);
  });

  test("best duo: best win rate with 5 or more matches together, then goal difference", () => {
    const ms = [
      ...Array.from({ length: 5 }, () => match(["a", "b"], ["c", "d"], 2, 1)),
      ...Array.from({ length: 5 }, () => match(["c", "d"], ["e", "f"], 3, 0)),
    ];
    // a+b won 5 of 5 by 1; c+d won 5 of 10; e+f won 0. a+b win on rate.
    assert.deepEqual(holder(titles(ms, 2, ["a", "b", "c", "d", "e", "f"]), "Best Duo"), ["a", "b"]);
    assert.equal(holder(titles(ms, 1, ["a", "b", "c", "d", "e", "f"]), "Best Duo"), undefined, "2v2 only");
  });
});

describe("earned badges", () => {
  const s = (id: string, ended = true): Session => ({
    id, groupId: "g", mode: "fair", size: 1, present: [], skipped: [], arrivals: {}, startedAt: "", endedAt: ended ? NOW : null,
  });
  const names = (b: { name: string }[]) => b.map((x) => x.name);

  test("first win, matches played, wins in a row and clean sheets", () => {
    const ms = Array.from({ length: 10 }, () => one("a", "b", 1, 0));
    const badges = names(earnedBadges("a", ms, [], [], NOW));
    assert.deepEqual(badges, [
      "First Win", "5 matches", "10 matches", "3 wins in a row", "5 wins in a row", "10 wins in a row", "5 unbeaten", "10 unbeaten", "Always Scores",
      "Rivals", "Big Night", "Marathon", "Goal Machine", "Clean Sheet", "10 clean sheets", "Shutout Streak", "Fortress", "Nail-biter",
      "One-Nil Merchant", "Unstoppable Night", "First Goal", "Iron Curtain", "Untouchable", "Nemesis",
    ]);
    assert.deepEqual(names(earnedBadges("b", ms, [], [], NOW)), ["5 matches", "10 matches", "Rivals", "Marathon"]);
  });

  test("big scores: hat-trick, goal fest, thrashing", () => {
    const got = names(earnedBadges("a", [one("a", "b", 5, 1)], [], [], NOW));
    for (const b of ["Hat-trick", "Goal Fest", "Thrashing"]) assert.ok(got.includes(b), b);
    const close = names(earnedBadges("a", [one("a", "b", 3, 2)], [], [], NOW));
    assert.ok(close.includes("Hat-trick") && !close.includes("Thrashing") && !close.includes("Goal Fest"));
    assert.ok(!names(earnedBadges("b", [one("a", "b", 5, 1)], [], [], NOW)).includes("Thrashing"), "losing side gets no thrashing");
  });

  test("goals in one match: a badge for each step up to 10, margins, thrillers and bore draws", () => {
    const got = (id: string, ms: Match[]) => names(earnedBadges(id, ms, [], [], NOW));
    const ladder = ["Hat-trick", "Poker", "Goal Fest", "Double Hat-trick", "Magnificent 7", "Super 8", "Cloud 9", "Perfect 10"];
    for (let goals = 3; goals <= 10; goals++) {
      const badges = got("a", [one("a", "b", goals, 0)]);
      ladder.forEach((b, i) => assert.equal(badges.includes(b), i + 3 <= goals, `${goals} goals: ${b}`));
    }
    const win = (a: number, b: number) => got("a", [one("a", "b", a, b)]);
    assert.ok(win(6, 0).includes("Demolition") && !win(6, 0).includes("Annihilation"));
    assert.ok(win(9, 1).includes("Annihilation"));
    assert.ok(!got("b", [one("a", "b", 9, 1)]).includes("Demolition"), "the losing side gets no margin badge");
    assert.ok(got("b", [one("a", "b", 5, 3)]).includes("Thriller"), "both sides get a thriller");
    assert.ok(!win(4, 3).includes("Thriller"));
    assert.ok(win(0, 0).includes("Bore Draw") && !win(1, 1).includes("Bore Draw"));
    const scoring = Array.from({ length: 10 }, () => one("a", "b", 1, 1, { sessionId: null }));
    assert.ok(got("a", scoring).includes("Always Scores") && !got("a", scoring.slice(1)).includes("Always Scores"));
  });

  test("the 25 added later: wins, runs, rivals, nights and clubs", () => {
    const got = (id: string, ms: Match[]) => names(earnedBadges(id, ms, [], [], NOW));
    // Revenge: beat b straight after losing to b.
    assert.ok(got("a", [one("a", "b", 0, 1), one("a", "b", 2, 0)]).includes("Revenge"));
    assert.ok(!got("a", [one("a", "b", 2, 0), one("a", "b", 2, 0)]).includes("Revenge"));
    // Even Steven: 3 draws in a row.
    const draws = Array.from({ length: 3 }, () => one("a", "b", 1, 1));
    assert.ok(got("a", draws).includes("Even Steven") && !got("a", draws.slice(1)).includes("Even Steven"));
    // 25 wins and Lone Wolf (25 in 1v1).
    const wins25 = Array.from({ length: 25 }, () => one("a", "b", 2, 0, { sessionId: null }));
    assert.ok(got("a", wins25).includes("25 wins") && got("a", wins25).includes("Lone Wolf"));
    assert.ok(!got("a", wins25.slice(1)).includes("25 wins"));
    // Sharpshooter: 3 a match over 10; not over 9.
    const sharp = Array.from({ length: 10 }, () => one("a", "b", 3, 4, { sessionId: null }));
    assert.ok(got("a", sharp).includes("Sharpshooter") && !got("a", sharp.slice(1)).includes("Sharpshooter"));
    // Club Hopper: 10 different clubs. Social Butterfly: 10 different opponents.
    const clubs = Array.from({ length: 10 }, (_, i) => one("a", `o${i}`, 1, 0, { sessionId: null, clubA: `Club ${i}` }));
    assert.ok(got("a", clubs).includes("Club Hopper") && got("a", clubs).includes("Social Butterfly"));
    // Iron Man: 20 matches in one session.
    const night = Array.from({ length: 20 }, () => one("a", "b", 0, 1));
    assert.ok(got("a", night).includes("Iron Man") && !got("a", night.slice(1)).includes("Iron Man"));
  });

  test("newer badges: bounce back, draws, penalties, opponents, clubs, weeks in a row", () => {
    const got = (id: string, ms: Match[]) => names(earnedBadges(id, ms, [], [], NOW));
    const lost3 = Array.from({ length: 3 }, () => one("a", "b", 0, 1, { sessionId: null }));
    assert.ok(got("a", [...lost3, one("a", "b", 1, 0, { sessionId: null })]).includes("Bounce Back"));
    assert.ok(!got("a", [...lost3.slice(1), one("a", "b", 1, 0, { sessionId: null })]).includes("Bounce Back"), "2 losses are not enough");
    assert.ok(got("a", Array.from({ length: 5 }, () => one("a", "b", 2, 2, { sessionId: null }))).includes("Draw Specialist"));
    const shootouts = Array.from({ length: 3 }, () => one("b", "a", 1, 1, { penaltyWinner: "a", sessionId: null }));
    assert.ok(got("b", shootouts).includes("Penalty Hero") && !got("a", shootouts).includes("Penalty Hero"));
    assert.ok(got("a", ["b", "c", "d", "e", "f"].map((x) => one("a", x, 0, 1, { sessionId: null }))).includes("Social Player"));
    const club = Array.from({ length: 10 }, (_, i) => one("a", "b", 0, 1, { sessionId: null, clubA: i % 2 ? "Arsenal" : " arsenal " }));
    assert.ok(got("a", club).includes("Loyal Fan") && !got("b", club).includes("Loyal Fan"));
    const weeks = [0, 1, 2, 3].map((w) => one("a", "b", 0, 1, { sessionId: null, ...at(new Date(Date.parse(NOW) - w * 7 * 86_400_000).toISOString()) }));
    assert.ok(got("a", weeks).includes("4 weeks in a row"));
    assert.ok(!got("a", weeks.slice(1)).includes("4 weeks in a row"));
  });

  test("streak ender: ended someone's win streak of 5 or more", () => {
    const ms = [...Array.from({ length: 5 }, () => one("a", "b", 1, 0)), one("c", "a", 2, 2)];
    assert.ok(names(earnedBadges("c", ms, [], [], NOW)).includes("Streak Ender"), "a draw ends a win streak too");
    assert.ok(!names(earnedBadges("b", ms, [], [], NOW)).includes("Streak Ender"));
  });

  test("perfect night: won every match of a finished session, at least 3", () => {
    const night = Array.from({ length: 3 }, () => one("a", "b", 1, 0, { sessionId: "n1" }));
    assert.ok(names(earnedBadges("a", night, [s("n1")], [], NOW)).includes("Perfect Night"));
    assert.ok(!names(earnedBadges("a", night, [s("n1", false)], [], NOW)).includes("Perfect Night"), "not while the night is running");
    assert.ok(!names(earnedBadges("a", night.slice(0, 2), [s("n1")], [], NOW)).includes("Perfect Night"));
  });

  test("season champion with the month and year", () => {
    const b = earnedBadges("a", [], [], [{ season: "2026-11", size: 1, playerId: "a" }], NOW);
    assert.deepEqual(b, [{ name: "Season Champion", detail: "1v1 · November 2026" }]);
  });
});

describe("the road to 100 badges", () => {
  const got = (id: string, ms: Match[], champions: { season: string; size: Size; playerId: string }[] = []) =>
    names(earnedBadges(id, ms, [], champions, NOW));
  const names = (b: { name: string }[]) => b.map((x) => x.name);

  test("first goal and first draw", () => {
    assert.ok(got("a", [one("a", "b", 1, 2)]).includes("First Goal"));
    assert.ok(!got("a", [one("a", "b", 0, 2)]).includes("First Goal"));
    assert.ok(got("a", [one("a", "b", 1, 1)]).includes("First Draw"));
  });

  test("big draws, avalanches and total domination", () => {
    assert.ok(got("a", [one("a", "b", 3, 3)]).includes("Shared Spoils"));
    assert.ok(!got("a", [one("a", "b", 2, 2)]).includes("Shared Spoils"));
    assert.ok(got("b", [one("a", "b", 7, 5)]).includes("Goal Avalanche"));
    assert.ok(got("a", [one("a", "b", 10, 0)]).includes("Total Domination"));
    assert.ok(!got("a", [one("a", "b", 9, 0)]).includes("Total Domination"));
  });

  test("untouchable needs 5 wins in a row without conceding", () => {
    const five = Array.from({ length: 5 }, () => one("a", "b", 2, 0));
    assert.ok(got("a", five).includes("Untouchable"));
    assert.ok(!got("a", [...five.slice(0, 4), one("a", "b", 2, 1)]).includes("Untouchable"));
  });

  test("shootouts, hat-trick hero and nemesis", () => {
    assert.ok(got("a", [one("a", "b", 1, 1, { penaltyWinner: "a" })]).includes("Cool Under Pressure"));
    assert.ok(got("a", Array.from({ length: 5 }, () => one("a", "b", 3, 4))).includes("Hat-trick Hero"));
    const ten = Array.from({ length: 10 }, () => one("a", "b", 2, 1));
    assert.ok(got("a", ten).includes("Nemesis"));
    assert.ok(!got("b", ten).includes("Nemesis"));
  });

  test("teammates: team builder and ride or die", () => {
    const mates = ["c", "d", "e", "f", "g"].map((t) => match(["a", t], ["x", "y"], 1, 0));
    assert.ok(got("a", mates).includes("Team Builder"));
    assert.ok(!got("a", mates.slice(0, 4)).includes("Team Builder"));
    assert.ok(got("a", Array.from({ length: 25 }, () => match(["a", "c"], ["x", "y"], 0, 1))).includes("Ride or Die"));
  });

  test("dynasty: top of the table in 3 months", () => {
    const won = (season: string) => ({ season, size: 1 as Size, playerId: "a" });
    assert.ok(got("a", [], [won("2026-10"), won("2026-11"), won("2026-12")]).includes("Dynasty"));
    assert.ok(!got("a", [], [won("2026-11"), won("2026-12")]).includes("Dynasty"));
  });
});

describe("badge descriptions", () => {
  test("there are 100 badges, each with its own name", async () => {
    const { BADGES } = await import("../src/lib/game/badge-info");
    assert.equal(BADGES.length, 100);
    assert.equal(new Set(BADGES.map((b) => b.name)).size, 100);
  });

  test("every badge the app can give has an icon and a description", async () => {
    const { BADGES, TITLES } = await import("../src/lib/game/badge-info");
    const known = new Set(BADGES.map((b) => b.name));
    const ms = [
      ...Array.from({ length: 12 }, () => one("a", "b", 5, 0)),
      ...Array.from({ length: 12 }, () => match(["a", "c"], ["b", "d"], 6, 0)),
    ];
    const got = earnedBadges("a", ms, [], [{ season: "2026-12", size: 1, playerId: "a" }], NOW).map((b) => b.name);
    for (const name of got) assert.ok(known.has(name), `${name} has no description`);
    for (const b of [...BADGES, ...TITLES]) assert.ok(b.icon && b.how, b.name);
  });
});
