// Chain Five: an online card-and-board game for 2 to 12 players in a group. Play a card from your
// hand, put a chip on a matching space, and make lines of five. The database deals, keeps every
// hand secret, checks each move and finds the lines (migration 20261225120000_chain_five.sql);
// this file is the same rules for the screen: the board, the cards, and where a card can go.

/** Ranks on the board, in order. Jacks are not on the board. */
export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "Q", "K"] as const;
export const SUITS = ["S", "H", "D", "C"] as const;
export type Suit = (typeof SUITS)[number];

export const SIZE = 10;
/** The four corners are free spaces: they count as everyone's chip. */
export const CORNERS = [0, 9, 90, 99] as const;
export const isCorner = (cell: number) => (CORNERS as readonly number[]).includes(cell);

/**
 * The board: 100 spaces, row by row. Each of the 48 cards that are not Jacks appears twice. The board is
 * four 5 by 5 quarters, each with a free corner: spades and hearts top left (A to K, row by row), diamonds
 * and clubs top right, and the second copies in the same order in the quarter below each, so a card's two
 * spaces are always four or five spaces apart.
 */
export const BOARD: readonly string[] = (() => {
  const board: string[] = Array(SIZE * SIZE).fill("");
  const quarter = (rows: number[], cols: number[], suits: Suit[]) => {
    const cells = rows.flatMap((r) => cols.map((c) => r * SIZE + c)).filter((cell) => !isCorner(cell));
    const cards = suits.flatMap((s) => RANKS.map((r) => r + s));
    cells.forEach((cell, i) => (board[cell] = cards[i]));
  };
  const top = [0, 1, 2, 3, 4];
  const bottom = [5, 6, 7, 8, 9];
  quarter(top, top, ["S", "H"]);
  quarter(top, bottom, ["D", "C"]);
  quarter(bottom, top, ["S", "H"]);
  quarter(bottom, bottom, ["D", "C"]);
  return board;
})();

/** Two-eyed Jacks (diamonds and clubs) are wild: a chip on any open space. */
export const isTwoEyed = (card: string) => card === "JD" || card === "JC";
/** One-eyed Jacks (spades and hearts) take an opponent's chip off, unless it is part of a finished line. */
export const isOneEyed = (card: string) => card === "JS" || card === "JH";
export const isJack = (card: string) => card[0] === "J";

export const suitOf = (card: string) => card.slice(-1) as Suit;
export const rankOf = (card: string) => card.slice(0, -1);
export const SUIT_SYMBOL: Record<Suit, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
export const isRed = (card: string) => suitOf(card) === "H" || suitOf(card) === "D";
export const cardLabel = (card: string) => `${rankOf(card)}${SUIT_SYMBOL[suitOf(card)]}`;
const SUIT_NAME: Record<Suit, string> = { S: "spades", H: "hearts", D: "diamonds", C: "clubs" };
const RANK_NAME: Record<string, string> = { A: "Ace", J: "Jack", Q: "Queen", K: "King" };
/** "Queen of hearts": for screen readers and the move log. */
export const cardName = (card: string) => `${RANK_NAME[rankOf(card)] ?? rankOf(card)} of ${SUIT_NAME[suitOf(card)]}`;

/** How many cards each player holds, by the number of players. */
export const HAND_SIZE: Record<number, number> = { 2: 7, 3: 6, 4: 6, 6: 5, 8: 4, 9: 4, 10: 3, 12: 3 };
export const PLAYER_COUNTS = [2, 3, 4, 6, 8, 9, 10, 12];

/**
 * How many teams a game of this many players can have: up to 3 play on their own (one team each); more
 * than 3 must split evenly into 2 or 3 teams. Empty when the number cannot play.
 */
export function teamOptions(players: number): number[] {
  if (!PLAYER_COUNTS.includes(players)) return [];
  if (players <= 3) return [players];
  return [2, 3].filter((t) => players % t === 0);
}

/** Lines of five needed to win: two with two teams, one with three. */
export const linesToWin = (teams: number) => (teams === 2 ? 2 : 1);

/** Team colours, by team number: blue and green, and red for a third team. */
export const TEAM_COLOURS = [
  { name: "Blue", chip: "#3b82f6" },
  { name: "Green", chip: "#22c55e" },
  { name: "Red", chip: "#ef4444" },
] as const;

/** Players sit round the table so teams alternate: seat 0 is team 0, seat 1 team 1, and so on. */
export const teamOfSeat = (seat: number, teams: number) => seat % teams;

/** A board space: "" when open, otherwise the team number of the chip on it, as text ("0", "1", "2"). */
export type Board = string[];

/** The spaces a card can be played on now. One-eyed Jacks: the opponents' chips not in a finished line. */
export function playableCells(card: string, board: Board, team: number, locked: number[]): number[] {
  const cells: number[] = [];
  for (let cell = 0; cell < SIZE * SIZE; cell++) {
    if (isCorner(cell)) continue;
    const chip = board[cell] ?? "";
    if (isOneEyed(card)) {
      if (chip !== "" && chip !== String(team) && !locked.includes(cell)) cells.push(cell);
    } else if (chip === "" && (isTwoEyed(card) || BOARD[cell] === card)) {
      cells.push(cell);
    }
  }
  return cells;
}

/**
 * No card in the hand can be played: then any card may be swapped for a new one, as often as needed
 * (otherwise the game could never go on).
 */
export const isStuck = (hand: string[], board: Board, team: number, locked: number[]) =>
  !hand.some((c) => playableCells(c, board, team, locked).length > 0);

/** A dead card: both its spaces are covered, so it can be swapped for a new one (once a turn). */
export const isDead = (card: string, board: Board) =>
  !isJack(card) && BOARD.every((c, cell) => c !== card || (board[cell] ?? "") !== "");

export type ChainLine = { team: number; cells: number[] };
export type ChainStatus = "lobby" | "playing" | "done";
export type ChainMove =
  | { seat: number; card: string; cell: number | null; kind: "chip" | "remove" | "dead" }
  /** The turn of a player who left the group, skipped by someone else. */
  | { seat: number; card: null; cell: null; kind: "skip"; reason?: "left" | "time" };

/** A game as everyone in the group sees it. Hands are not here: each player reads only their own. */
export type ChainGame = {
  id: string;
  groupId: string;
  /** Null once whoever made it deleted their account. */
  createdBy: string | null;
  status: ChainStatus;
  teams: number;
  /** User ids, in seat order. */
  seats: string[];
  /** Whose turn: an index into seats. */
  turn: number;
  board: Board;
  /** Spaces that are part of a finished line: they cannot be taken off. */
  locked: number[];
  lines: ChainLine[];
  /** Each seat's last played card (its discard pile, face up). */
  discards: Record<string, string>;
  deckLeft: number;
  winner: number | null;
  lastMove: ChainMove | null;
  deadUsed: boolean;
  createdAt: string;
  /** Minutes each turn may take before others can skip it; null for no limit. */
  turnLimit: number | null;
  /** When the current turn began. */
  turnStartedAt: string;
  /** When the game was won or ended; null while it is on. */
  finishedAt: string | null;
};

export type ChainState = { game: ChainGame; hand: string[] } | null;

/** The time per turn the host can pick, in minutes (null: no limit). 12 hours unless changed. */
export const TURN_LIMITS: { minutes: number | null; label: string; short: string }[] = [
  { minutes: 10, label: "10 minutes", short: "10m" },
  { minutes: 60, label: "1 hour", short: "1h" },
  { minutes: 720, label: "12 hours", short: "12h" },
  { minutes: 1440, label: "1 day", short: "24h" },
  { minutes: null, label: "No limit", short: "Off" },
];
export const turnLimitLabel = (minutes: number | null) => TURN_LIMITS.find((t) => t.minutes === minutes)?.label ?? "No limit";

/** When the current turn's time runs out (ms since 1970), or null with no limit. */
export const turnDeadline = (game: Pick<ChainGame, "turnLimit" | "turnStartedAt">) =>
  game.turnLimit === null ? null : Date.parse(game.turnStartedAt) + game.turnLimit * 60_000;

/** Time left, short: "11h 20m", "9m", "under a minute". */
export function timeLeftLabel(ms: number) {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "under a minute";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h${m ? ` ${m}m` : ""}` : `${m}m`;
}

/** Lines each team has finished. */
export const linesOf = (game: ChainGame, team: number) => game.lines.filter((l) => l.team === team).length;

// ---------------------------------------------------------------------------------------------
// Points (owner's request, 25 December 2026): 5 for each line of five your team makes, 5 more for
// winning the game, and 5 off for losing it. In teams, every teammate gets the team's points. Only games that were won
// count: a game ended early gives nobody points. The table starts at 0 each month (UTC), like the
// group's other games, with an all-time total beside it.
// ---------------------------------------------------------------------------------------------

export const POINTS_PER_LINE = 5;
export const POINTS_FOR_WIN = 5;
export const POINTS_FOR_LOSS = -5;

/** A finished game, as the points table needs it. */
export type ChainResult = { id: string; seats: string[]; teams: number; lines: ChainLine[]; winner: number; finishedAt: string };

/** What one game gives a team: 5 a line, +5 for the win, -5 for a loss. */
export function gamePoints(result: Pick<ChainResult, "lines" | "winner">, team: number) {
  const lines = result.lines.filter((l) => l.team === team).length;
  return lines * POINTS_PER_LINE + (result.winner === team ? POINTS_FOR_WIN : POINTS_FOR_LOSS);
}

export type ChainPointsRow = { userId: string; points: number; lines: number; wins: number; played: number };

/**
 * The points table: everyone who played, most points first (then more wins, then fewer games). With a
 * month ("2026-12"), only games finished that month.
 */
export function chainTable(results: ChainResult[], month?: string): ChainPointsRow[] {
  const rows = new Map<string, ChainPointsRow>();
  for (const r of results) {
    if (month && r.finishedAt.slice(0, 7) !== month) continue;
    r.seats.forEach((userId, seat) => {
      const team = teamOfSeat(seat, r.teams);
      const row = rows.get(userId) ?? { userId, points: 0, lines: 0, wins: 0, played: 0 };
      row.points += gamePoints(r, team);
      row.lines += r.lines.filter((l) => l.team === team).length;
      row.wins += r.winner === team ? 1 : 0;
      row.played += 1;
      rows.set(userId, row);
    });
  }
  return [...rows.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || a.played - b.played || a.userId.localeCompare(b.userId));
}
