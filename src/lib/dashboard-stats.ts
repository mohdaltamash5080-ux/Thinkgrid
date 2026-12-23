import type { GameInfo } from "@/config/games";
import { addDays } from "./progression";

export interface HistoryDay {
  game_id: string;
  day: string;
  rounds: number;
  accuracy_sum: number;
  duration_ms_sum: number;
}

export interface WeekSummary {
  rounds: number;
  /** 0 to 1, or null with no rounds to average. */
  accuracy: number | null;
  minutes: number;
  /** The last seven days, oldest first. */
  days: { day: string; rounds: number }[];
}

export function summariseWeek(history: readonly HistoryDay[], today: string): WeekSummary {
  const days = Array.from({ length: 7 }, (_, i) => ({ day: addDays(today, i - 6), rounds: 0 }));
  let accuracySum = 0;
  let duration = 0;
  for (const row of history) {
    const slot = days.find((d) => d.day === row.day);
    if (!slot) continue;
    slot.rounds += row.rounds;
    accuracySum += row.accuracy_sum;
    duration += row.duration_ms_sum;
  }
  const rounds = days.reduce((sum, d) => sum + d.rounds, 0);
  return { rounds, accuracy: rounds ? accuracySum / rounds : null, minutes: Math.round(duration / 60_000), days };
}

export interface Recommendation {
  game: GameInfo;
  /** Days since it was last played, or null if not in the history given. */
  daysSince: number | null;
}

/** Games left longest first. Those never played lead. */
export function recommend(games: readonly GameInfo[], history: readonly HistoryDay[], today: string): Recommendation[] {
  const last = new Map<string, string>();
  for (const { game_id, day } of history) if (day > (last.get(game_id) ?? "")) last.set(game_id, day);
  return games
    .map((game) => {
      const day = last.get(game.id);
      return { game, daysSince: day ? Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000) : null };
    })
    .sort((a, b) => (b.daysSince ?? Infinity) - (a.daysSince ?? Infinity) || 0);
}
