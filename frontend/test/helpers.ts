import { suggest } from "../src/lib/game/queue";
import type { Match, Mode, Session, Size } from "../src/lib/game/types";

let clock = Date.parse("2026-12-01T18:00:00Z");
/** Each match is one minute after the one before. */
export const tick = () => new Date((clock += 60_000)).toISOString();

export const match = (sideA: string[], sideB: string[], goalsA: number, goalsB: number, extra: Partial<Match> = {}): Match => ({
  id: `${sideA.join("")}-${sideB.join("")}-${goalsA}${goalsB}-${clock}`,
  groupId: "g",
  sessionId: "s",
  sideA,
  sideB,
  goalsA,
  goalsB,
  halfLength: 4,
  clubA: "",
  clubB: "",
  penaltyWinner: null,
  playedAt: tick(),
  createdBy: null,
  updatedAt: "",
  ...extra,
});

export const one = (a: string, b: string, goalsA: number, goalsB: number, extra: Partial<Match> = {}) => match([a], [b], goalsA, goalsB, extra);

export const session = (mode: Mode, present: string[], size: Size = 1, extra: Partial<Session> = {}): Session => ({
  id: "s",
  groupId: "g",
  mode,
  size,
  present,
  skipped: [],
  arrivals: Object.fromEntries(present.map((id) => [id, 0])),
  startedAt: "2026-12-01T18:00:00Z",
  endedAt: null,
  ...extra,
});

export const next = (s: Session, matches: Match[], ratings: Record<string, number> = {}, winLimit = 3) =>
  suggest({ session: s, matches, name: (id) => id, rating: (id) => ratings[id] ?? 1000, winLimit });

export const ids = (s: { sideA: string[]; sideB: string[] } | null) => (s ? [...s.sideA, ...s.sideB] : []);
