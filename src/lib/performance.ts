import type { GameId } from "@/config/games";
import { weekStart } from "./challenges";
import { addDays } from "./progression";

export const ranges = {
  days: { label: "Last 30 days", unit: "day", count: 30 },
  weeks: { label: "Last 12 weeks", unit: "week", count: 12 },
  months: { label: "Last 12 months", unit: "month", count: 12 },
} as const;
export type RangeId = keyof typeof ranges;
export const isRange = (value: unknown): value is RangeId => typeof value === "string" && Object.hasOwn(ranges, value);

/** One game in one day, week or month, as returned by get_performance. */
export interface PerformanceRow {
  start: string;
  game: GameId;
  rounds: number;
  best: number;
  accuracySum: number;
  durationMs: number;
  reactionMs: number | null;
}

const monthsBack = (day: string, months: number) => {
  const date = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - months);
  return date.toISOString().slice(0, 10);
};

/** The first day of each period in the range, oldest first, so quiet periods show as gaps. */
export function periodsFor(range: RangeId, today: string): string[] {
  const { count, unit } = ranges[range];
  return Array.from({ length: count }, (_, i) => {
    const back = count - 1 - i;
    if (unit === "day") return addDays(today, -back);
    return unit === "week" ? addDays(weekStart(today), -7 * back) : monthsBack(today, back);
  });
}

export function periodLabel(range: RangeId, start: string): string {
  const options: Intl.DateTimeFormatOptions =
    range === "months" ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" };
  return new Date(`${start}T00:00:00Z`).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
}

/** Values by period. Null where there is nothing to show, never zero in place of missing. */
export type Series = readonly (number | null)[];

export interface PerformanceReport {
  labels: readonly string[];
  totals: { rounds: number; accuracy: number | null; minutes: number };
  rounds: Series;
  accuracy: Series;
  reaction(game: GameId): Series;
  best(game: GameId): Series;
}

export function buildReport(range: RangeId, today: string, rows: readonly PerformanceRow[]): PerformanceReport {
  const periods = periodsFor(range, today);
  const byPeriod = periods.map((start) => rows.filter((row) => row.start === start));
  const sum = (list: readonly PerformanceRow[], pick: (row: PerformanceRow) => number) => list.reduce((n, row) => n + pick(row), 0);
  const accuracyOf = (list: readonly PerformanceRow[]) => {
    const rounds = sum(list, (r) => r.rounds);
    return rounds ? sum(list, (r) => r.accuracySum) / rounds : null;
  };
  const forGame = (game: GameId, pick: (row: PerformanceRow) => number | null) =>
    byPeriod.map((list) => {
      const row = list.find((r) => r.game === game);
      return row ? pick(row) : null;
    });
  const inRange = byPeriod.flat();

  return {
    labels: periods.map((start) => periodLabel(range, start)),
    totals: {
      rounds: sum(inRange, (r) => r.rounds),
      accuracy: accuracyOf(inRange),
      minutes: Math.round(sum(inRange, (r) => r.durationMs) / 60_000),
    },
    rounds: byPeriod.map((list) => sum(list, (r) => r.rounds)),
    accuracy: byPeriod.map(accuracyOf),
    reaction: (game) => forGame(game, (row) => row.reactionMs),
    best: (game) => forGame(game, (row) => row.best),
  };
}
