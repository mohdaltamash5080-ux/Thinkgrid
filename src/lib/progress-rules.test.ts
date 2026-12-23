import { describe, expect, it } from "vitest";
import { gameIds } from "@/config/games";
import { achievements, earned, type PlayerFacts } from "./achievements";
import { challengeEnds, planChallenge, weekStart } from "./challenges";
import { buildReport, type PerformanceRow, periodsFor } from "./performance";
import { addDays } from "./progression";

const nothing: PlayerFacts = {
  rounds: 0, games: 0, flawless: 0, bestScore: 0, longestStreak: 0, fastestReaction: null, dailies: 0, weeklies: 0,
};

describe("achievements", () => {
  it("gives a new player none, and an expert all of them", () => {
    expect(earned(nothing)).toEqual([]);
    const expert = { rounds: 250, games: 8, flawless: 10, bestScore: 800, longestStreak: 14, fastestReaction: 260, dailies: 10, weeklies: 1 };
    expect(earned(expert)).toHaveLength(achievements.length);
  });

  it("unlocks exactly at the target", () => {
    expect(earned({ ...nothing, longestStreak: 2 })).toEqual([]);
    expect(earned({ ...nothing, longestStreak: 3 })).toEqual(["streak-3"]);
    expect(earned({ ...nothing, fastestReaction: 261 })).toEqual([]);
  });
});

describe("challenges", () => {
  it("starts weeks on Monday", () => {
    expect(["2026-12-21", "2026-12-23", "2026-12-27", "2026-12-28"].map(weekStart)).toEqual([
      "2026-12-21", "2026-12-21", "2026-12-21", "2026-12-28",
    ]);
  });

  it("goes through every game before repeating one", () => {
    const run = (step: number, cadence: "daily" | "weekly") =>
      Array.from({ length: 8 }, (_, i) => planChallenge(cadence, addDays("2026-12-21", i * step)).gameId);
    expect(new Set(run(1, "daily"))).toEqual(new Set(gameIds));
    expect(new Set(run(7, "weekly"))).toEqual(new Set(gameIds));
  });

  it("keeps one weekly challenge from Monday to Sunday", () => {
    expect(planChallenge("weekly", "2026-12-27")).toEqual(planChallenge("weekly", "2026-12-21"));
    expect(challengeEnds("weekly", "2026-12-21").toISOString()).toBe("2026-12-28T00:00:00.000Z");
    expect(challengeEnds("daily", "2026-12-31").toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("performance report", () => {
  const today = "2026-12-23";
  const row = (start: string, game: PerformanceRow["game"], more: Partial<PerformanceRow> = {}): PerformanceRow => ({
    start, game, rounds: 1, best: 100, accuracySum: 1, durationMs: 60_000, reactionMs: null, ...more,
  });

  it("lists periods that match how the database groups them", () => {
    expect(periodsFor("days", today)).toHaveLength(30);
    expect(periodsFor("days", today).at(-1)).toBe(today);
    expect(periodsFor("weeks", today).slice(-2)).toEqual(["2026-12-14", "2026-12-21"]);
    expect(periodsFor("months", today)[0]).toBe("2026-01-01");
    expect(periodsFor("months", "2026-03-31").at(-2)).toBe("2026-02-01");
  });

  it("weights accuracy by rounds and leaves gaps empty", () => {
    const report = buildReport("days", today, [
      row(today, "sudoku", { rounds: 3, accuracySum: 3 }),
      row(today, "reaction-speed", { rounds: 1, accuracySum: 0, reactionMs: 280 }),
      row("2020-01-01", "sudoku", { rounds: 50 }),
    ]);
    expect(report.totals).toEqual({ rounds: 4, accuracy: 0.75, minutes: 2 });
    expect(report.accuracy.slice(-2)).toEqual([null, 0.75]);
    expect(report.rounds.slice(-2)).toEqual([0, 4]);
    expect(report.reaction("reaction-speed").at(-1)).toBe(280);
    expect(report.best("pattern-iq").every((v) => v === null)).toBe(true);
  });
});
