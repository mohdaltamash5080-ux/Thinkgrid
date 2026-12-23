import { createRng } from "../core/rng";

export const MAX_LEVEL = 12;
export const MAX_MISTAKES = 3;

export interface LevelConfig {
  /** Tiles along one side of the square board. */
  size: number;
  /** How many tiles light up. */
  targets: number;
  /** How long the pattern stays visible. */
  revealMs: number;
}

export type Phase = "idle" | "showing" | "recall" | "cleared" | "failed";

export interface MatrixState {
  phase: Phase;
  level: number;
  config: LevelConfig;
  targets: readonly number[];
  found: readonly number[];
  missed: readonly number[];
  /** Total across the levels cleared in this run. */
  score: number;
}

export type MatrixAction =
  | { type: "start"; seed: number; level?: number }
  /** Shows a board that was dealt elsewhere. */
  | { type: "load"; level: number; targets: readonly number[] }
  | { type: "hide" }
  | { type: "timeout" }
  | { type: "press"; tile: number }
  | { type: "advance"; seed: number };

/** Difficulty curve: 3 tiles on a 3x3 board up to 14 tiles on a 7x7 board. */
export function levelConfig(level: number): LevelConfig {
  const l = Math.min(Math.max(Math.trunc(level), 1), MAX_LEVEL);
  return {
    size: Math.min(3 + Math.floor((l - 1) / 2), 7),
    targets: l + 2,
    revealMs: 1200 + (l + 2) * 160,
  };
}

/** Distinct tile indexes, sorted, fully determined by the seed. */
export function generatePattern(seed: number, config: LevelConfig): number[] {
  const tiles = Array.from({ length: config.size ** 2 }, (_, i) => i);
  return createRng(seed)
    .shuffle(tiles)
    .slice(0, config.targets)
    .sort((a, b) => a - b);
}

/** Ten points a tile, times the level, less a quarter for each mistake. */
export function levelScore(level: number, targets: number, mistakes: number): number {
  return Math.round(targets * 10 * level * Math.max(0, 1 - mistakes * 0.25));
}

export const initialState: MatrixState = {
  phase: "idle",
  level: 1,
  config: levelConfig(1),
  targets: [],
  found: [],
  missed: [],
  score: 0,
};

function deal(level: number, seed: number, score: number): MatrixState {
  const config = levelConfig(level);
  return { phase: "showing", level, config, targets: generatePattern(seed, config), found: [], missed: [], score };
}

export function matrixReducer(state: MatrixState, action: MatrixAction): MatrixState {
  switch (action.type) {
    case "start":
      return deal(Math.min(Math.max(action.level ?? 1, 1), MAX_LEVEL), action.seed, 0);

    case "load":
      return { ...initialState, phase: "showing", level: action.level, config: levelConfig(action.level), targets: action.targets };

    case "timeout":
      return state.phase === "recall" ? { ...state, phase: "failed" } : state;

    case "hide":
      return state.phase === "showing" ? { ...state, phase: "recall" } : state;

    case "advance":
      return state.phase === "cleared"
        ? deal(Math.min(state.level + 1, MAX_LEVEL), action.seed, state.score)
        : state;

    case "press": {
      const { tile } = action;
      const onBoard = Number.isInteger(tile) && tile >= 0 && tile < state.config.size ** 2;
      if (state.phase !== "recall" || !onBoard || state.found.includes(tile) || state.missed.includes(tile)) {
        return state;
      }
      if (!state.targets.includes(tile)) {
        const missed = [...state.missed, tile];
        return { ...state, missed, phase: missed.length >= MAX_MISTAKES ? "failed" : "recall" };
      }
      const found = [...state.found, tile];
      if (found.length < state.targets.length) return { ...state, found };
      return {
        ...state,
        found,
        phase: "cleared",
        score: state.score + levelScore(state.level, state.targets.length, state.missed.length),
      };
    }
  }
}
