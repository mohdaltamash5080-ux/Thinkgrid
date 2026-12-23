import { describe, expect, it } from "vitest";
import { dailyPuzzle, fitsNumberRule, generatePuzzle, utcDayKey } from "./engine";

const puzzles = Array.from({ length: 5000 }, (_, seed) => generatePuzzle(seed, (seed % 8) + 1));

describe("generatePuzzle", () => {
  it("produces both kinds, with four distinct options and a valid answer", () => {
    expect(new Set(puzzles.map((p) => p.kind))).toEqual(new Set(["number", "glyph"]));
    for (const p of puzzles) {
      expect(new Set(p.options.map((o) => JSON.stringify(o))).size).toBe(4);
      expect(p.options[p.answerIndex]).toEqual(p.sequence[p.missingIndex]);
      expect(p.missingIndex).toBeGreaterThanOrEqual(2);
    }
  });

  it("leaves exactly one number option that fits any rule in the game", () => {
    for (const p of puzzles) {
      if (p.kind !== "number") continue;
      const fitting = p.options.filter((option) =>
        fitsNumberRule(p.sequence.map((v, i) => (i === p.missingIndex ? option : v))),
      );
      expect(fitting).toEqual([p.sequence[p.missingIndex]]);
    }
  });

  it("only uses positive numbers", () => {
    for (const p of puzzles) {
      if (p.kind === "number") expect([...p.sequence, ...p.options].every((n) => n > 0)).toBe(true);
    }
  });

  it("does not favour an answer position", () => {
    const counts = [0, 0, 0, 0];
    for (const p of puzzles) counts[p.answerIndex]!++;
    for (const c of counts) expect(c / puzzles.length).toBeCloseTo(0.25, 1);
  });
});

describe("dailyPuzzle", () => {
  it("is the same for everyone on one UTC day and changes at midnight UTC", () => {
    const late = utcDayKey(new Date("2026-12-23T23:59:59Z"));
    const next = utcDayKey(new Date("2026-12-24T00:00:00Z"));
    expect(late).toBe("2026-12-23");
    expect(dailyPuzzle(late)).toEqual(dailyPuzzle("2026-12-23"));
    expect(dailyPuzzle(late)).not.toEqual(dailyPuzzle(next));
  });
});
