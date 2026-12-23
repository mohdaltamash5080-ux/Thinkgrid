import { blend, type Engine, guessAdjusted, partSeed, requireLength, speedBetween } from "../core/engine";
import { generatePuzzle, type Glyph, type PatternPuzzle } from "./engine";

const QUESTIONS = 8;
export const PATTERN_LIMIT_MS = 150_000;

export type PatternQuestion =
  | { kind: "number"; sequence: readonly (number | null)[]; options: readonly number[] }
  | { kind: "glyph"; sequence: readonly (Glyph | null)[]; options: readonly Glyph[] };
export interface PatternRound {
  puzzles: readonly PatternPuzzle[];
}
export interface PatternRoundPuzzle {
  questions: readonly PatternQuestion[];
}
export interface AnswerMoves {
  /** Option chosen for each question, or null for none. */
  answers: readonly (number | null)[];
  ms: number;
}

function hideAnswer(puzzle: PatternPuzzle): PatternQuestion {
  const { missingIndex } = puzzle;
  return puzzle.kind === "number"
    ? { kind: "number", options: puzzle.options, sequence: puzzle.sequence.map((v, i) => (i === missingIndex ? null : v)) }
    : { kind: "glyph", options: puzzle.options, sequence: puzzle.sequence.map((v, i) => (i === missingIndex ? null : v)) };
}

/** What goes wrong when the chosen piece is put in the gap. */
export function explainWrongPiece(puzzle: PatternPuzzle, chosen: number): string {
  const { missingIndex } = puzzle;
  if (puzzle.kind === "glyph") {
    const [picked, right] = [puzzle.options[chosen]!, puzzle.options[puzzle.answerIndex]!];
    const faults = [
      picked.shape !== right.shape && `the shape there should be a ${right.shape}, not a ${picked.shape}`,
      picked.colour !== right.colour && `the colour should be ${right.colour}, not ${picked.colour}`,
    ].filter(Boolean);
    return `Following both cycles, ${faults.join(", and ")}.`;
  }
  const steps = (values: readonly number[]) =>
    values.slice(1).map((v, i) => v - values[i]!).map((d) => (d < 0 ? `−${-d}` : `+${d}`)).join(", ");
  const withChoice = puzzle.sequence.map((v, i) => (i === missingIndex ? puzzle.options[chosen]! : v));
  return `With ${puzzle.options[chosen]} in the gap the steps would be ${steps(withChoice)}. They should be ${steps(puzzle.sequence)}.`;
}

export const engine: Engine<PatternRound, PatternRoundPuzzle, AnswerMoves> = {
  version: 1,
  deal: (seed, level) => ({
    puzzles: Array.from({ length: QUESTIONS }, (_, i) => generatePuzzle(partSeed(seed, i), level)),
  }),
  present: (round) => ({ questions: round.puzzles.map(hideAnswer) }),
  maxDurationMs: () => PATTERN_LIMIT_MS,

  grade({ puzzles }, { answers, ms }) {
    requireLength(answers, puzzles.length);
    const right = puzzles.filter((p, i) => answers[i] === p.answerIndex).length;
    const answered = answers.filter((a) => a !== null).length;
    return {
      accuracy: right / puzzles.length,
      quality: blend(guessAdjusted(right, answered - right, puzzles.length, 4), speedBetween(ms, 40_000, PATTERN_LIMIT_MS), 0.25),
      durationMs: ms,
      minimumMs: answered * 300,
      review: puzzles.map((p, i) => {
        const chosen = answers[i]!;
        const wrong = chosen !== null && chosen !== p.answerIndex && chosen in p.options;
        return { chosen, answer: p.answerIndex, explanation: [p.explanation], ...(wrong && { note: explainWrongPiece(p, chosen) }) };
      }),
    };
  },
};
