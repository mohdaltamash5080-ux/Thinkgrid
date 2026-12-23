import { describe, expect, it } from "vitest";
import {
  generatePattern,
  initialState,
  levelConfig,
  levelScore,
  matrixReducer,
  MAX_LEVEL,
  MAX_MISTAKES,
  type MatrixState,
} from "./engine";

const play = (state: MatrixState, tiles: readonly number[]) =>
  tiles.reduce((s, tile) => matrixReducer(s, { type: "press", tile }), state);

const recallState = (seed = 7, level = 1) =>
  matrixReducer(matrixReducer(initialState, { type: "start", seed, level }), { type: "hide" });

const wrongTiles = (s: MatrixState) =>
  Array.from({ length: s.config.size ** 2 }, (_, i) => i).filter((t) => !s.targets.includes(t));

describe("generatePattern", () => {
  it("gives distinct tiles inside the board at every level", () => {
    for (let level = 1; level <= MAX_LEVEL; level++) {
      const config = levelConfig(level);
      for (let seed = 0; seed < 200; seed++) {
        const pattern = generatePattern(seed, config);
        expect(new Set(pattern).size).toBe(config.targets);
        expect(pattern.every((t) => t >= 0 && t < config.size ** 2)).toBe(true);
      }
    }
  });

  it("repeats for the same seed and varies across seeds", () => {
    const config = levelConfig(6);
    expect(generatePattern(42, config)).toEqual(generatePattern(42, config));
    const distinct = new Set(Array.from({ length: 50 }, (_, s) => generatePattern(s, config).join()));
    expect(distinct.size).toBeGreaterThan(45);
  });
});

describe("levelConfig", () => {
  it("never gets easier, and always leaves enough wrong tiles to fail on", () => {
    for (let level = 1; level <= MAX_LEVEL; level++) {
      const now = levelConfig(level);
      expect(now.size ** 2 - now.targets).toBeGreaterThanOrEqual(MAX_MISTAKES);
      if (level > 1) {
        const before = levelConfig(level - 1);
        expect(now.targets).toBeGreaterThan(before.targets);
        expect(now.size).toBeGreaterThanOrEqual(before.size);
      }
    }
  });
});

describe("matrixReducer", () => {
  it("ignores presses while the pattern is showing", () => {
    const showing = matrixReducer(initialState, { type: "start", seed: 1 });
    expect(matrixReducer(showing, { type: "press", tile: 0 })).toBe(showing);
  });

  it("clears the level in any order and awards full points", () => {
    const s = recallState();
    const done = play(s, [...s.targets].reverse());
    expect(done.phase).toBe("cleared");
    expect(done.score).toBe(levelScore(1, s.targets.length, 0));
  });

  it("fails on the third mistake and awards nothing", () => {
    const s = recallState();
    const done = play(s, wrongTiles(s).slice(0, MAX_MISTAKES));
    expect(done.phase).toBe("failed");
    expect(done.score).toBe(0);
  });

  it("ignores repeats and tiles off the board", () => {
    const s = recallState();
    const once = play(s, [s.targets[0]!]);
    expect(play(once, [s.targets[0]!, -1, 99, 1.5])).toBe(once);
  });

  it("takes a quarter off for each mistake", () => {
    const s = recallState();
    const done = play(s, [wrongTiles(s)[0]!, ...s.targets]);
    expect(done.score).toBe(Math.round(levelScore(1, s.targets.length, 0) * 0.75));
  });

  it("carries the score forward, stops at the top level and resets on restart", () => {
    const s = recallState(3, MAX_LEVEL);
    const next = matrixReducer(play(s, s.targets), { type: "advance", seed: 4 });
    expect(next.level).toBe(MAX_LEVEL);
    expect(next.score).toBeGreaterThan(0);
    expect(matrixReducer(next, { type: "start", seed: 5 }).score).toBe(0);
  });

  it("only advances from a cleared level", () => {
    const s = recallState();
    expect(matrixReducer(s, { type: "advance", seed: 9 })).toBe(s);
  });
});
