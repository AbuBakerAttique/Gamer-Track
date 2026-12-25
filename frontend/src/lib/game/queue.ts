import { resultOf } from "./rankings";
import type { Match, QueueEntry, Session, Suggestion } from "./types";

export const DEFAULT_WIN_LIMIT = 3;

export type QueueInput = {
  session: Session;
  /** Every match of this session, any order. */
  matches: Match[];
  name: (id: string) => string;
  /** Current season rating for the session's match size. */
  rating: (id: string) => number;
  winLimit: number;
};

export type QueueResult = {
  suggestion: Suggestion | null;
  waiting: QueueEntry[];
  /** Round robin only: every pair of present players has played. */
  roundRobinDone: boolean;
};

const sameTeam = (x: string[], y: string[]) => x.length === y.length && x.every((id) => y.includes(id));
const inMatch = (m: Match, id: string) => m.sideA.includes(id) || m.sideB.includes(id);
const joinNames = (ids: string[], name: (id: string) => string) => ids.map(name).join(" & ");

/**
 * Who stays on after a match in winner stays on: the winners, or after a draw the noted
 * penalty winner. Nobody stays after a draw without a penalty winner.
 */
export function stayersOf(m: Match): string[] | null {
  const result = resultOf(m);
  if (result === 1) return m.sideA;
  if (result === 0) return m.sideB;
  if (m.penaltyWinner === "a") return m.sideA;
  if (m.penaltyWinner === "b") return m.sideB;
  return null;
}

/**
 * Place in the queue: the index of the last match played, or for someone who has not
 * played yet, just before the first match after they arrived. Lower has waited longer.
 */
const placeIn = (session: Session, played: Match[]) => (id: string) => {
  const last = played.map((m) => inMatch(m, id)).lastIndexOf(true);
  return last >= 0 ? last : (session.arrivals[id] ?? 0) - 0.5;
};

/** All present players that the next suggestion may use, in queue order. */
function queueOrder(input: QueueInput, played: Match[], exclude: string[]) {
  const { session } = input;
  const count = (id: string) => played.filter((m) => inMatch(m, id)).length;
  const place = placeIn(session, played);
  return session.present
    .filter((id) => !exclude.includes(id))
    .sort(
      (x, y) =>
        (session.mode === "winner" ? 0 : count(x) - count(y)) ||
        place(x) - place(y) ||
        session.present.indexOf(x) - session.present.indexOf(y),
    );
}

/** How many matches tonight had these two players on the same side. */
const together = (played: Match[], pair: string[]) => played.filter((m) => sameTeam(m.sideA, pair) || sameTeam(m.sideB, pair)).length;

/**
 * The split of four players into two teams of two: partners who have played together least tonight
 * first, so the same teams do not repeat all night (owner, 25 December 2026); then the most even.
 */
export function bestSplit(four: string[], rating: (id: string) => number, played: Match[] = []) {
  const [a, b, c, d] = four;
  const splits: [string[], string[]][] = [
    [[a, b], [c, d]],
    [[a, c], [b, d]],
    [[a, d], [b, c]],
  ];
  const team = (ids: string[]) => ids.reduce((s, id) => s + rating(id), 0) / ids.length;
  const gap = ([x, y]: [string[], string[]]) => Math.abs(team(x) - team(y));
  const used = ([x, y]: [string[], string[]]) => together(played, x) + together(played, y);
  const [sideA, sideB] = splits.sort((x, y) => used(x) - used(y) || gap(x) - gap(y))[0];
  return { sideA, sideB, teamRatings: [Math.round(team(sideA)), Math.round(team(sideB))] as [number, number] };
}

export function suggest(input: QueueInput): QueueResult {
  const { session, name, rating, winLimit } = input;
  const size = session.size;
  const played = input.matches
    .filter((m) => m.sessionId === session.id && m.sideA.length === size)
    .sort((x, y) => x.playedAt.localeCompare(y.playedAt) || x.id.localeCompare(y.id));
  const count = (id: string) => played.filter((m) => inMatch(m, id)).length;
  const entries = (ids: string[]) => ids.map((playerId) => ({ playerId, played: count(playerId) }));

  // Skipped players sit out the next suggestion, unless too few would be left.
  const skipped = session.skipped.filter((id) => session.present.includes(id));
  const enough = (exclude: string[]) => session.present.filter((id) => !exclude.includes(id)).length >= size * 2;
  const skip = enough(skipped) ? skipped : [];

  const done = (suggestion: Suggestion | null, roundRobinDone = false): QueueResult => {
    const inIt = suggestion ? [...suggestion.sideA, ...suggestion.sideB] : [];
    return { suggestion, waiting: entries(queueOrder(input, played, inIt)), roundRobinDone };
  };

  if (session.present.length < size * 2) return done(null);

  const skipNote = skip.length ? ` ${joinNames(skip, name)} skipped this one.` : "";

  // 2v2 with exactly four players not sitting out: the teams follow the order of who is
  // here, first two v last two. "Change players" and Skip save that order, so every phone
  // and the TV show the same teams.
  const playing = session.present.filter((id) => !skip.includes(id));
  if (size === 2 && skip.length > 0 && playing.length === 4) {
    const [sideA, sideB] = [playing.slice(0, 2), playing.slice(2)];
    return done({
      sideA,
      sideB,
      reason: `${joinNames(sideA, name)} v ${joinNames(sideB, name)}, the four not sitting out.${skipNote}`,
      teamRatings: teamRatings(sideA, sideB, rating),
    });
  }
  const last = played.at(-1);

  if (session.mode === "round_robin") {
    const present = session.present.filter((id) => !skip.includes(id));
    const playedPair = (x: string, y: string) =>
      played.some((m) => (m.sideA[0] === x && m.sideB[0] === y) || (m.sideA[0] === y && m.sideB[0] === x));
    // Exactly two not sitting out: that pair, home and away in the order of who is here.
    // "Change players" sets this up, also for a pair that has played each other already.
    if (skip.length && present.length === 2) {
      const [x, y] = present;
      const why = playedPair(x, y) ? "chosen by an admin for a rematch" : "they have not played each other yet";
      return done({ sideA: [x], sideB: [y], reason: `${name(x)} v ${name(y)}: ${why}.${skipNote}` });
    }
    const allPairs: [string, string][] = [];
    for (let i = 0; i < session.present.length; i++)
      for (let j = i + 1; j < session.present.length; j++) allPairs.push([session.present[i], session.present[j]]);
    if (allPairs.every(([x, y]) => playedPair(x, y))) return done(null, true);

    const order = queueOrder(input, played, []);
    const wait = (id: string) => order.indexOf(id);
    const open = allPairs
      .filter(([x, y]) => present.includes(x) && present.includes(y) && !playedPair(x, y))
      .sort(
        ([a1, b1], [a2, b2]) =>
          count(a1) + count(b1) - (count(a2) + count(b2)) ||
          Math.min(wait(a1), wait(b1)) - Math.min(wait(a2), wait(b2)) ||
          Math.max(wait(a1), wait(b1)) - Math.max(wait(a2), wait(b2)),
      );
    // Only skipped players have games left: ignore the skip.
    const pair = open[0] ?? allPairs.find(([x, y]) => !playedPair(x, y))!;
    const [x, y] = wait(pair[0]) <= wait(pair[1]) ? pair : [pair[1], pair[0]];
    const left = allPairs.filter(([p, q]) => !playedPair(p, q)).length;
    return done({
      sideA: [x],
      sideB: [y],
      reason: `${name(x)} v ${name(y)}: they have not played each other yet. ${left} ${left === 1 ? "match" : "matches"} left in the round robin.${skipNote}`,
    });
  }

  if (session.mode === "winner" && last) {
    const stayers = stayersOf(last);
    if (stayers && stayers.every((id) => session.present.includes(id) && !skip.includes(id))) {
      let streak = 0;
      for (let i = played.length - 1; i >= 0; i--) {
        const s = stayersOf(played[i]);
        if (!s || !sameTeam(s, stayers)) break;
        streak += 1;
      }
      const challengers = queueOrder(input, played, [...stayers, ...skip]).slice(0, size);
      // 2v2 with only four players: the same two teams would play all night, so partners change instead.
      const onlyFour = size === 2 && session.present.filter((id) => !skip.includes(id)).length === 4;
      if (onlyFour) {
        const four = session.present.filter((id) => !skip.includes(id));
        return done(pick(four, size, rating, name, "Only four are here, so partners change each match. ", skipNote, played));
      }
      const won = resultOf(last) !== 0.5;
      const how = won ? "won the last match" : "won the last match on penalties";
      if (streak < winLimit && challengers.length === size) {
        const waited = `${joinNames(challengers, name)} ${challengers.length > 1 ? "have" : "has"} waited longest.`;
        return done({
          sideA: stayers,
          sideB: challengers,
          reason: `${joinNames(stayers, name)} ${how} and ${stayers.length > 1 ? "stay" : "stays"} on. ${waited}${skipNote}`,
          ...(size === 2 ? { teamRatings: teamRatings(stayers, challengers, rating) } : {}),
        });
      }
      // The win limit is reached: the stayers sit this one out if enough others are waiting.
      if (enough([...stayers, ...skip])) {
        const order = queueOrder(input, played, [...stayers, ...skip]);
        const limit = `${joinNames(stayers, name)} won ${streak} in a row and ${stayers.length > 1 ? "sit" : "sits"} this one out.`;
        return done(pick(order, size, rating, name, `${limit} `, skipNote, played));
      }
    }
  }

  if (session.mode === "random") return done(randomDraw(session, played, skip, rating, name, skipNote));

  const order = queueOrder(input, played, skip);
  let prefix = "";
  if (session.mode === "winner" && last && !stayersOf(last)) prefix = "The last match was a draw, so both sides go to the back. ";
  if (session.mode === "fair" && size === 1) return done(fairPair(order, played, placeIn(session, played), rating, name, skipNote));
  return done(pick(order, size, rating, name, prefix, skipNote, played));
}

/** A number from a string (FNV-1a), to seed the random draw. */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Shuffles a copy, driven by a seed (mulberry32), so the same seed always gives the same order. */
export function seededShuffle<T>(items: T[], seed: number): T[] {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const sameMatchup = (x: { sideA: string[]; sideB: string[] }, y: { sideA: string[]; sideB: string[] }) =>
  (sameTeam(x.sideA, y.sideA) && sameTeam(x.sideB, y.sideB)) || (sameTeam(x.sideA, y.sideB) && sameTeam(x.sideB, y.sideA));

/**
 * Random: the next match is drawn from everyone here who is not sitting out, teams included in 2v2.
 * The draw is seeded by the session, the number of matches played and who is here, so every phone
 * and the TV show the same match, and a new draw comes after each result. The exact last match is
 * not drawn again while anyone else could play.
 */
function randomDraw(session: Session, played: Match[], skip: string[], rating: (id: string) => number, name: (id: string) => string, suffix: string): Suggestion {
  const size = session.size;
  const pool = session.present.filter((id) => !skip.includes(id));
  const base = `${session.id}:${played.length}:${[...pool].sort().join(",")}`;
  const last = played.at(-1);
  const canAvoid = pool.length > size * 2;
  let draw = seededShuffle(pool, hash(base));
  for (let attempt = 1; attempt < 20; attempt++) {
    const sides = { sideA: draw.slice(0, size), sideB: draw.slice(size, size * 2) };
    if (!canAvoid || !last || !sameMatchup(sides, last)) break;
    draw = seededShuffle(pool, hash(`${base}:${attempt}`));
  }
  const [sideA, sideB] = [draw.slice(0, size), draw.slice(size, size * 2)];
  return {
    sideA,
    sideB,
    reason: `${joinNames(sideA, name)} v ${joinNames(sideB, name)}, drawn at random from the ${pool.length} who are here.${suffix}`,
    ...(size === 2 ? { teamRatings: teamRatings(sideA, sideB, rating) } : {}),
  };
}

function teamRatings(x: string[], y: string[], rating: (id: string) => number): [number, number] {
  const team = (ids: string[]) => Math.round(ids.reduce((s, id) => s + rating(id), 0) / ids.length);
  return [team(x), team(y)];
}

/** The longest-waiting players; in 2v2 split into new partners where possible, then the most even teams. */
function pick(order: string[], size: number, rating: (id: string) => number, name: (id: string) => string, prefix: string, suffix: string, played: Match[] = []): Suggestion {
  if (size === 1) {
    const [x, y] = order;
    return { sideA: [x], sideB: [y], reason: `${prefix}${name(x)} and ${name(y)} have waited longest.${suffix}` };
  }
  const split = bestSplit(order.slice(0, 4), rating, played);
  const fresh = together(played, split.sideA) + together(played, split.sideB) === 0;
  const how = played.length && fresh ? "New partners: teams that have not played together tonight" : "The most even split";
  return {
    ...split,
    reason: `${prefix}${how}, from the four who have waited longest.${suffix}`,
  };
}

/**
 * Fair rotation, 1v1: the player with fewest matches and the longest wait goes first.
 * Their opponent is chosen by fewest matches, then someone they have not just played, then
 * longest wait, then the closest rating. Not-just-played comes before wait so that four
 * players do not repeat a-b, c-d, a-b, c-d all night.
 */
function fairPair(
  order: string[],
  played: Match[],
  place: (id: string) => number,
  rating: (id: string) => number,
  name: (id: string) => string,
  suffix: string,
): Suggestion {
  const first = order[0];
  const count = (id: string) => played.filter((m) => inMatch(m, id)).length;
  const lastOfFirst = [...played].reverse().find((m) => inMatch(m, first));
  const justPlayed = (id: string) => (lastOfFirst && inMatch(lastOfFirst, id) ? 1 : 0);
  const [second] = order
    .slice(1)
    .sort(
      (x, y) =>
        count(x) - count(y) ||
        justPlayed(x) - justPlayed(y) ||
        place(x) - place(y) ||
        Math.abs(rating(x) - rating(first)) - Math.abs(rating(y) - rating(first)),
    );
  const reason =
    count(first) === 0 ? `${name(first)} has not played yet.` : `${name(first)} has played least and waited longest.`;
  return { sideA: [first], sideB: [second], reason: `${reason} ${name(second)} is next in line.${suffix}` };
}

/**
 * Who is here, reordered so the four players of a 2v2 come home, home, away, away (each
 * keeps one of the four places they had). Everyone else stays where they were.
 */
export function withTeamsInOrder(present: string[], sideA: string[], sideB: string[]): string[] {
  const four = [...sideA, ...sideB];
  const places = present.flatMap((id, i) => (four.includes(id) ? [i] : []));
  const next = [...present];
  places.forEach((place, i) => (next[place] = four[i]));
  return next;
}
