import { describe, expect, it } from "vitest";
import { correctDuration, isPlausible } from "./round-timing";

describe("isPlausible", () => {
  it("allows small clock differences and nothing more", () => {
    expect(isPlausible({ durationMs: 10_000, minimumMs: 500 }, 9_000)).toBe(true);
    expect(isPlausible({ durationMs: 10_000, minimumMs: 500 }, 8_000)).toBe(false);
    expect(isPlausible({ durationMs: 100, minimumMs: 60_000 }, 5_000)).toBe(false);
  });
});

describe("correctDuration", () => {
  it("raises a duration that hides time, and leaves an honest one", () => {
    expect(correctDuration({ ms: 5_000 }, 90_000, 150_000)).toEqual({ ms: 70_000 });
    expect(correctDuration({ ms: 60_000 }, 66_000, 150_000)).toEqual({ ms: 60_000 });
  });

  it("never raises past the time limit, and ignores moves without a duration", () => {
    expect(correctDuration({ ms: 5_000 }, 900_000, 150_000)).toEqual({ ms: 150_000 });
    expect(correctDuration({ responses: [1] }, 1, 1)).toEqual({ responses: [1] });
  });
});
