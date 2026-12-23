import { type Engine, clamp01, requireLength } from "../core/engine";
import { createRng, type Rng } from "../core/rng";

/** Letters that do not rhyme or sound alike when spoken. */
export const LETTERS = ["C", "H", "K", "L", "Q", "R", "S", "T"] as const;
const SCORED = 20;

export interface NBackRound {
  n: number;
  /** Time from one step to the next. */
  stepMs: number;
  positions: readonly number[];
  letters: readonly number[];
}
export interface NBackMoves {
  /** For each step, whether the player called a match. */
  position: readonly boolean[];
  letter: readonly boolean[];
}

export const nFor = (level: number) => (level === 1 ? 1 : level <= 4 ? 2 : level <= 7 ? 3 : 4);
export const stepFor = (level: number) => 3100 - level * 100;

/** A stream where exactly `matches` of the scored steps repeat the one n before. */
function stream(rng: Rng, n: number, symbols: number, matches: number): number[] {
  const isMatch = rng.shuffle(Array.from({ length: SCORED }, (_, i) => i < matches));
  const out: number[] = Array.from({ length: n }, () => rng.int(0, symbols - 1));
  for (const match of isMatch) {
    const target = out[out.length - n]!;
    out.push(match ? target : (target + rng.int(1, symbols - 1)) % symbols);
  }
  return out;
}

export const isMatch = (values: readonly number[], n: number, step: number) => step >= n && values[step] === values[step - n];

function gradeStream(values: readonly number[], calls: readonly boolean[], n: number) {
  let hits = 0;
  let falseAlarms = 0;
  let matches = 0;
  for (let step = n; step < values.length; step++) {
    const match = isMatch(values, n, step);
    if (match) matches++;
    if (calls[step] && match) hits++;
    if (calls[step] && !match) falseAlarms++;
  }
  const others = SCORED - matches;
  return {
    correct: hits + (others - falseAlarms),
    // Hits less false alarms, so calling every step, or none, is worth nothing.
    marks: clamp01(hits / matches - falseAlarms / others),
  };
}

export const engine: Engine<NBackRound, NBackRound, NBackMoves> = {
  version: 1,
  deal(seed, level) {
    const rng = createRng(seed);
    const n = nFor(level);
    return { n, stepMs: stepFor(level), positions: stream(rng, n, 9, 6), letters: stream(rng, n, LETTERS.length, 6) };
  },
  present: (round) => round,
  maxDurationMs: (level) => (SCORED + nFor(level)) * stepFor(level),

  grade({ n, stepMs, positions, letters }, moves) {
    requireLength(moves.position, positions.length);
    requireLength(moves.letter, letters.length);
    const position = gradeStream(positions, moves.position, n);
    const letter = gradeStream(letters, moves.letter, n);
    const durationMs = positions.length * stepMs;
    return {
      accuracy: (position.correct + letter.correct) / (SCORED * 2),
      quality: (position.marks + letter.marks) / 2,
      durationMs,
      minimumMs: durationMs * 0.95,
    };
  },
};
