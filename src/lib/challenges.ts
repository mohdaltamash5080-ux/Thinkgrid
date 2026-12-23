import type { GameId } from "@/config/games";
import { addDays } from "./progression";

export const cadences = ["daily", "weekly"] as const;
export type Cadence = (typeof cadences)[number];
export const isCadence = (value: string): value is Cadence => (cadences as readonly string[]).includes(value);

export interface ChallengePlan {
  startsOn: string;
  gameId: GameId;
  level: number;
  xp: number;
}

// Neighbouring days use different skills, and the longer games fall to the week.
const dailyGames: readonly GameId[] = [
  "memory-matrix", "mental-maths", "stroop", "pattern-iq", "reaction-speed", "logic-detective", "dual-n-back", "sudoku",
];
const weeklyGames: readonly GameId[] = [
  "sudoku", "dual-n-back", "logic-detective", "mental-maths", "memory-matrix", "pattern-iq", "stroop", "reaction-speed",
];

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

/** The Monday on or before a day. Day 0, 1 January 1970, was a Thursday. */
export const weekStart = (day: string) => addDays(day, -((dayNumber(day) + 3) % 7));

/** Which game, level and reward a day or week has. The puzzle itself comes from a random seed kept by the server. */
export function planChallenge(cadence: Cadence, today: string): ChallengePlan {
  if (cadence === "daily") {
    return { startsOn: today, gameId: dailyGames[dayNumber(today) % dailyGames.length]!, level: 3, xp: 25 };
  }
  const startsOn = weekStart(today);
  const week = (dayNumber(startsOn) + 3) / 7;
  return { startsOn, gameId: weeklyGames[week % weeklyGames.length]!, level: 6, xp: 60 };
}

export const challengeEnds = (cadence: Cadence, startsOn: string) =>
  new Date(`${addDays(startsOn, cadence === "daily" ? 1 : 7)}T00:00:00Z`);
