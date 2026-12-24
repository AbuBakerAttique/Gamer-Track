// Every earned badge and title, with an icon and how to get it. The rules live in badges.ts;
// keep these descriptions in step with them.
import type { TitleName } from "./types";

export type BadgeInfo = { name: string; icon: string; how: string };

export const BADGES: BadgeInfo[] = [
  { name: "First Win", icon: "🥇", how: "Win your first match." },
  { name: "5 matches", icon: "🎮", how: "Play 5 matches." },
  { name: "10 matches", icon: "🕹️", how: "Play 10 matches." },
  { name: "25 matches", icon: "🎯", how: "Play 25 matches." },
  { name: "50 matches", icon: "💪", how: "Play 50 matches." },
  { name: "100 matches", icon: "💯", how: "Play 100 matches." },
  { name: "3 wins in a row", icon: "🔥", how: "Win 3 matches in a row. A draw or a loss ends the run." },
  { name: "5 wins in a row", icon: "⚡", how: "Win 5 matches in a row." },
  { name: "10 wins in a row", icon: "👑", how: "Win 10 matches in a row." },
  { name: "5 unbeaten", icon: "🛡️", how: "Play 5 matches in a row without losing." },
  { name: "10 unbeaten", icon: "🏰", how: "Play 10 matches in a row without losing." },
  { name: "4 weeks in a row", icon: "📅", how: "Play at least one match every week for 4 weeks in a row." },
  { name: "8 weeks in a row", icon: "🗓️", how: "Play at least one match every week for 8 weeks in a row." },
  { name: "Bounce Back", icon: "🔄", how: "Win straight after losing 3 or more in a row." },
  { name: "Hat-trick", icon: "🎩", how: "Score 3 or more goals in one match." },
  { name: "Poker", icon: "🃏", how: "Score 4 or more goals in one match." },
  { name: "Goal Fest", icon: "🎉", how: "Score 5 or more goals in one match." },
  { name: "Double Hat-trick", icon: "🎪", how: "Score 6 or more goals in one match." },
  { name: "Magnificent 7", icon: "🌠", how: "Score 7 or more goals in one match." },
  { name: "Super 8", icon: "🎱", how: "Score 8 or more goals in one match." },
  { name: "Cloud 9", icon: "☁️", how: "Score 9 or more goals in one match." },
  { name: "Perfect 10", icon: "🔟", how: "Score 10 or more goals in one match." },
  { name: "Thrashing", icon: "💥", how: "Win a match by 4 goals or more." },
  { name: "Demolition", icon: "🏗️", how: "Win a match by 6 goals or more." },
  { name: "Annihilation", icon: "☄️", how: "Win a match by 8 goals or more." },
  { name: "Thriller", icon: "🍿", how: "Play a match with 8 or more goals in it, both sides together." },
  { name: "Bore Draw", icon: "😴", how: "Draw a match 0-0 (without a penalty shootout)." },
  { name: "Always Scores", icon: "📈", how: "Score in 10 matches in a row." },
  { name: "50 goals", icon: "⚽", how: "Score 50 goals in total." },
  { name: "100 goals", icon: "🚀", how: "Score 100 goals in total." },
  { name: "200 goals", icon: "🌟", how: "Score 200 goals in total." },
  { name: "500 goals", icon: "🪐", how: "Score 500 goals in total." },
  { name: "Clean Sheet", icon: "🧤", how: "Finish a match without conceding." },
  { name: "10 clean sheets", icon: "🧱", how: "Finish 10 matches without conceding." },
  { name: "Shutout Streak", icon: "🔒", how: "Keep 3 clean sheets in a row." },
  { name: "Dynamic Duo", icon: "🤝", how: "Win 10 matches in 2v2." },
  { name: "Team Player", icon: "👥", how: "Play 25 matches in 2v2." },
  { name: "Rivals", icon: "⚔️", how: "Play the same opponent 10 times in 1v1." },
  { name: "Social Player", icon: "🌍", how: "Play 5 different opponents in 1v1." },
  { name: "Draw Specialist", icon: "🤷", how: "Draw 5 matches." },
  { name: "Penalty Hero", icon: "🥅", how: "Win 3 penalty shootouts." },
  { name: "Loyal Fan", icon: "❤️", how: "Play 10 matches with the same club." },
  { name: "Big Night", icon: "🌙", how: "Win 5 matches in one session." },
  { name: "Marathon", icon: "🏃", how: "Play 10 matches in one session." },
  { name: "Goal Machine", icon: "🏭", how: "Score 10 goals in one session." },
  { name: "Goal Rush", icon: "🌊", how: "Score 20 goals in one session." },
  { name: "Perfect Night", icon: "✨", how: "Win every match of a session, with at least 3 played." },
  { name: "Streak Ender", icon: "✂️", how: "Stop someone's run of 5 or more wins." },
  { name: "Season Champion", icon: "🏆", how: "Finish a month top of the table." },
];

/** Titles have one holder at a time and change hands during the month. */
export const TITLES: { name: TitleName; icon: string; how: string }[] = [
  { name: "Champion", icon: "🏆", how: "Top of this month's table." },
  { name: "On Fire", icon: "🔥", how: "The longest current win streak, 3 or more." },
  { name: "Top Scorer", icon: "⚽", how: "Most goals this month." },
  { name: "Golden Boot", icon: "👟", how: "Most goals per match this month, with at least 5 matches." },
  { name: "Brick Wall", icon: "🧱", how: "Fewest goals conceded per match this month, with at least 5 matches." },
  { name: "Giant Killer", icon: "🗡️", how: "Beat the opponent with the biggest rating lead this month." },
  { name: "Grinder", icon: "⏱️", how: "Most matches this month." },
  { name: "Best Duo", icon: "🤜", how: "The 2v2 pair with the best record this month, at least 5 matches." },
  { name: "Wooden Spoon", icon: "🥄", how: "Bottom of this month's table. Only if the group turns on banter badges." },
];

export const badgeInfo = (name: string) => BADGES.find((b) => b.name === name);
