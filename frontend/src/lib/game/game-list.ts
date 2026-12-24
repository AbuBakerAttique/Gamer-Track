// Games a group can pick from a list when adding one, beside the built-in football (FIFA / EA FC).
// Picking one fills in its name and how it is played; "Other" takes any name.
import type { GameFormat } from "./card-games";

export type GamePreset = { name: string; emoji: string; format: GameFormat };

export const GAME_LIST: { group: string; games: GamePreset[] }[] = [
  {
    group: "Board games",
    games: [
      { name: "Ludo", emoji: "🎲", format: "ffa" },
      { name: "Carrom", emoji: "🎯", format: "ffa" },
      { name: "Chess", emoji: "♟️", format: "ffa" },
      { name: "Snakes and Ladders", emoji: "🐍", format: "ffa" },
      { name: "Monopoly", emoji: "🏠", format: "ffa" },
      { name: "Scrabble", emoji: "🔤", format: "ffa" },
      { name: "Sequence", emoji: "🟦", format: "teams" },
    ],
  },
  {
    group: "Card games",
    games: [
      { name: "UNO", emoji: "🃏", format: "ffa" },
      { name: "Teen Patti", emoji: "🃏", format: "ffa" },
      { name: "Rummy", emoji: "🃏", format: "ffa" },
      { name: "Poker", emoji: "♠️", format: "ffa" },
      { name: "Bluff", emoji: "🃏", format: "ffa" },
      { name: "Rung", emoji: "♥️", format: "teams" },
      { name: "Spades", emoji: "♠️", format: "teams" },
    ],
  },
  {
    group: "Video games",
    games: [
      { name: "Tekken", emoji: "🥊", format: "ffa" },
      { name: "Mortal Kombat", emoji: "🥊", format: "ffa" },
      { name: "Street Fighter", emoji: "🥊", format: "ffa" },
      { name: "Mario Kart", emoji: "🏎️", format: "ffa" },
      { name: "Fall Guys", emoji: "👑", format: "ffa" },
      { name: "Call of Duty", emoji: "🎮", format: "ffa" },
    ],
  },
];

const BY_NAME = new Map(GAME_LIST.flatMap((g) => g.games).map((p) => [p.name.toLowerCase(), p]));

export const gamePreset = (name: string): GamePreset | undefined => BY_NAME.get(name.trim().toLowerCase());

/** The emoji shown beside a game's name: its own when it is from the list, a die otherwise. */
export const gameEmoji = (name: string) => gamePreset(name)?.emoji ?? "🎲";
