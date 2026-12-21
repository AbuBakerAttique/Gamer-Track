const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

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
export type Group = {
  id: string;
  name: string;
  players: Player[];
  matches: Match[];
  session: { present: string[]; mode: "fair" | "winner"; size: 1 | 2 } | null;
  tables: Record<"1v1" | "2v2", Row[]>;
  suggestion: { sideA: string[]; sideB: string[]; reason: string } | null;
};
export type GroupSummary = { id: string; name: string; players: number };

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  }).catch(() => {
    throw new Error("Cannot reach the server. Is the backend running?");
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? "Something went wrong");
  return data as T;
}
