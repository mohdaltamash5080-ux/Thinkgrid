import { expect, it } from "vitest";
import { activeStreak, addDays, levelFromXp } from "./progression";

it.each([
  [0, 1, 0, 100],
  [99, 1, 99, 100],
  [100, 2, 0, 150],
  [249, 2, 149, 150],
  [250, 3, 0, 200],
])("%i XP is level %i with %i of %i", (xp, level, earned, needed) => {
  expect(levelFromXp(xp)).toEqual({ level, earned, needed });
});

it("moves days across month and year ends", () => {
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
});

it("keeps a streak through today and yesterday, then drops it", () => {
  expect(activeStreak(5, "2026-12-23", "2026-12-23")).toBe(5);
  expect(activeStreak(5, "2026-12-22", "2026-12-23")).toBe(5);
  expect(activeStreak(5, "2026-12-21", "2026-12-23")).toBe(0);
  expect(activeStreak(0, null, "2026-12-23")).toBe(0);
});
