import { expect, it } from "vitest";
import { type GameId, games } from "@/config/games";
import { recommend, summariseWeek } from "./dashboard-stats";

const today = "2026-12-23";
const row = (game_id: string, day: string, rounds = 1, accuracy_sum = 0.5) => ({
  game_id, day, rounds, accuracy_sum, duration_ms_sum: rounds * 60_000,
});
const game = (id: GameId) => games.find((g) => g.id === id)!;

it("covers exactly the last seven days and weights accuracy by rounds", () => {
  const week = summariseWeek(
    [row("a", today, 3, 3), row("b", today, 1, 0), row("a", "2026-12-17"), row("a", "2026-12-16", 9)],
    today,
  );
  expect(week.rounds).toBe(5);
  expect(week.accuracy).toBeCloseTo(3.5 / 5);
  expect(week.minutes).toBe(5);
  expect(week.days.map((d) => d.rounds)).toEqual([1, 0, 0, 0, 0, 0, 4]);
});

it("has no accuracy to show without rounds", () => {
  expect(summariseWeek([], today)).toMatchObject({ rounds: 0, accuracy: null, minutes: 0 });
});

it("recommends unplayed games, then the longest neglected", () => {
  const some = [game("stroop"), game("sudoku"), game("pattern-iq")];
  const picks = recommend(some, [row("stroop", today), row("sudoku", "2026-12-20"), row("sudoku", "2026-12-01")], today);
  expect(picks.map((p) => [p.game.id, p.daysSince])).toEqual([["pattern-iq", null], ["sudoku", 3], ["stroop", 0]]);
});
