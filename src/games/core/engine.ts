import { seedFromString } from "./rng";

export const MAX_DIFFICULTY = 8;
export const MAX_SCORE = 1000;

export interface ReviewItem {
  /** Index of the option the player chose, or null if they ran out of time or skipped. */
  chosen: number | null;
  answer: number;
  explanation: readonly string[];
  /** For a wrong pick: what rules out the option the player chose. */
  note?: string;
}

export interface Grade {
  /** Share of answers that were right, 0 to 1. Shown to the player. */
  accuracy: number;
  /** How good the round was, 0 to 1, with speed and guessing accounted for. Turned into the score. */
  quality: number;
  durationMs: number;
  /** The least time these moves could have taken. The server refuses anything faster. */
  minimumMs: number;
  medianReactionMs?: number;
  review?: readonly ReviewItem[];
}

/**
 * What every game provides. All of it is pure, so the server can deal a round,
 * hand over only `present(round)`, and later grade the moves against the same round.
 */
export interface Engine<Round, Puzzle, Moves> {
  /** Raise this when a change would grade an old round differently. */
  version: number;
  deal(seed: number, level: number): Round;
  /** Swaps checked, stored puzzles in for some of the dealt ones. Only for games that support it. */
  mix?(round: Round, stored: readonly unknown[]): Round;
  /** What the browser may see. Leaves out answers that the player should not be handed. */
  present(round: Round): Puzzle;
  grade(round: Round, moves: Moves): Grade;
  /** The longest a round can take, from first move to last. */
  maxDurationMs(level: number): number;
}

/** Thrown when moves do not fit the round they claim to belong to. */
export class InvalidMoves extends Error {}

export function requireLength(list: readonly unknown[], length: number): void {
  if (list.length !== length) throw new InvalidMoves(`Expected ${length} entries, got ${list.length}`);
}

/** A perfect round is worth 300 on level 1 and 1000 on level 8, in every game. */
export const scoreFor = (level: number, quality: number) => Math.round(clamp01(quality) * (200 + 100 * level));

/** 5 to 55 XP. A round that scores nothing earns nothing, so idling does not pay. */
export const xpForScore = (score: number) => (score > 0 ? 5 + Math.round(score / 20) : 0);

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** 1 at or under `best`, 0 at or over `worst`, and a straight line between. */
export const speedBetween = (ms: number, best: number, worst: number) => clamp01((worst - ms) / (worst - best));

/** Blends correctness with speed. Speed alone is worth nothing. */
export const blend = (correctness: number, speed: number, speedWeight: number) =>
  clamp01(correctness) * (1 - speedWeight + speedWeight * speed);

/** Marks for multiple choice, where picking at random averages zero. */
export const guessAdjusted = (right: number, wrong: number, total: number, options: number) =>
  clamp01((right - wrong / (options - 1)) / total);

export function median(values: readonly number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** Independent seeds for the parts of one round. */
export const partSeed = (seed: number, part: number) => seedFromString(`${seed}:${part}`);
