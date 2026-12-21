export type Player = { id: string; name: string };

export type Match = {
  id: string;
  sideA: string[];
  sideB: string[];
  goalsA: number;
  goalsB: number;
  halfLength: number;
  clubA: string;
  clubB: string;
  playedAt: string;
  sessionId: string | null;
};

export type Mode = "fair" | "winner";

export type Session = { id: string; present: string[]; mode: Mode; size: 1 | 2 };

export type Group = {
  id: string;
  name: string;
  players: Player[];
  matches: Match[];
  session: Session | null;
};

export type Row = {
  playerId: string;
  rating: number;
  goalPoints: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  adjustedDiff: number;
};

export type Suggestion = { sideA: string[]; sideB: string[]; reason: string };
