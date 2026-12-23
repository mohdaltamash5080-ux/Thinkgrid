import { createRng, type Rng, seedFromString } from "../core/rng";

export const SHAPES = ["circle", "square", "triangle", "diamond"] as const;
export const COLOURS = ["violet", "cyan", "amber"] as const;

export type Shape = (typeof SHAPES)[number];
export type Colour = (typeof COLOURS)[number];

export interface Glyph {
  shape: Shape;
  colour: Colour;
}

interface PuzzleBase<T> {
  sequence: readonly T[];
  /** Position hidden from the player. */
  missingIndex: number;
  options: readonly T[];
  answerIndex: number;
  explanation: string;
}

export type NumberPuzzle = PuzzleBase<number> & { kind: "number" };
export type GlyphPuzzle = PuzzleBase<Glyph> & { kind: "glyph" };
export type PatternPuzzle = NumberPuzzle | GlyphPuzzle;

const LENGTH = 6;

/**
 * Every number rule the game uses. Checking each wrong option against all of
 * them means no puzzle ships with a second defensible answer from this set.
 */
const NUMBER_RULES: readonly ((s: readonly number[]) => boolean)[] = [
  // constant step
  (s) => s.every((v, i) => i < 1 || v - s[i - 1]! === s[1]! - s[0]!),
  // constant ratio
  (s) => s.every((v, i) => i < 1 || v * s[0]! === s[i - 1]! * s[1]!),
  // the step itself changes by a constant amount
  (s) => s.every((v, i) => i < 3 || v - 2 * s[i - 1]! + s[i - 2]! === s[2]! - 2 * s[1]! + s[0]!),
  // two steps that alternate
  (s) => s.every((v, i) => i < 3 || v - s[i - 1]! === s[i - 2]! - s[i - 3]!),
  // every step is the same multiple of the step before it
  (s) => s.every((v, i) => i < 2 || (v - s[i - 1]!) * (s[1]! - s[0]!) === (s[i - 1]! - s[i - 2]!) * (s[2]! - s[1]!)),
  // each number is the sum of the two before it
  (s) => s.every((v, i) => i < 2 || v === s[i - 1]! + s[i - 2]!),
];

export const fitsNumberRule = (sequence: readonly number[]) => NUMBER_RULES.some((rule) => rule(sequence));

/** Rules by the level they first appear on. */
const RULE_LEVELS = [1, 2, 4, 3, 5, 7] as const;

function buildNumbers(rng: Rng, level: number): { sequence: number[]; explanation: string } {
  const iterate = (first: number, step: (prev: number, i: number) => number) => {
    const out = [first];
    while (out.length < LENGTH) out.push(step(out[out.length - 1]!, out.length));
    return out;
  };

  const available = RULE_LEVELS.flatMap((from, rule) => (level >= from ? [rule] : []));
  // The newest three keep high levels from being filled with easy rules.
  switch (rng.pick(available.sort((a, b) => RULE_LEVELS[a]! - RULE_LEVELS[b]!).slice(-3))) {
    case 0: {
      const step = rng.int(3, 14);
      return { sequence: iterate(rng.int(2, 30), (p) => p + step), explanation: `Each number is ${step} more than the one before.` };
    }
    case 1: {
      const ratio = rng.int(2, 3);
      return {
        sequence: iterate(rng.int(2, 5), (p) => p * ratio),
        explanation: `Each number is ${ratio} times the one before.`,
      };
    }
    case 2: {
      const step = rng.int(2, 6);
      const growth = rng.int(1, 4);
      return {
        sequence: iterate(rng.int(1, 15), (p, i) => p + step + growth * (i - 1)),
        explanation: `The gap starts at ${step} and grows by ${growth} each time.`,
      };
    }
    case 3: {
      const up = rng.int(6, 12);
      const down = rng.int(2, 5);
      return {
        sequence: iterate(rng.int(5, 20), (p, i) => (i % 2 ? p + up : p - down)),
        explanation: `The sequence alternates: add ${up}, then take away ${down}.`,
      };
    }
    case 5: {
      const add = rng.int(1, 9);
      return { sequence: iterate(rng.int(2, 9), (p) => p * 2 + add), explanation: `Double each number, then add ${add}.` };
    }
    default: {
      const sequence = [rng.int(1, 5), rng.int(3, 9)];
      while (sequence.length < LENGTH) sequence.push(sequence.at(-1)! + sequence.at(-2)!);
      return { sequence, explanation: "Each number is the sum of the two before it." };
    }
  }
}

function numberPuzzle(rng: Rng, level: number): NumberPuzzle {
  const { sequence, explanation } = buildNumbers(rng, level);
  const missingIndex = rng.int(2, LENGTH - 1);
  const answer = sequence[missingIndex]!;
  const fits = (value: number) => fitsNumberRule(sequence.map((v, i) => (i === missingIndex ? value : v)));

  const wrong: number[] = [];
  for (const offset of rng.shuffle([-1, 1, -2, 2, -3, 3, -4, 4, -10, 10])) {
    const candidate = answer + offset;
    if (candidate > 0 && !sequence.includes(candidate) && !fits(candidate)) wrong.push(candidate);
    if (wrong.length === 3) break;
  }
  // Large offsets always fail every rule, so this only tops up a short list.
  for (let extra = 11; wrong.length < 3; extra++) if (!fits(answer + extra)) wrong.push(answer + extra);

  const options = rng.shuffle([answer, ...wrong]);
  return { kind: "number", sequence, missingIndex, options, answerIndex: options.indexOf(answer), explanation };
}

function glyphPuzzle(rng: Rng): GlyphPuzzle {
  const shapes = rng.shuffle(SHAPES).slice(0, 3);
  const colours = rng.shuffle(COLOURS).slice(0, 2);
  const at = (i: number): Glyph => ({ shape: shapes[i % 3]!, colour: colours[i % 2]! });
  const sequence = Array.from({ length: LENGTH }, (_, i) => at(i));
  const missingIndex = rng.int(2, LENGTH - 1);
  const answer = at(missingIndex);

  // Each wrong option breaks the shape cycle, the colour cycle, or both.
  const otherColour = colours[(missingIndex + 1) % 2]!;
  const otherShapes = shapes.filter((s) => s !== answer.shape);
  const options = rng.shuffle<Glyph>([
    answer,
    { shape: answer.shape, colour: otherColour },
    { shape: otherShapes[0]!, colour: answer.colour },
    { shape: otherShapes[1]!, colour: otherColour },
  ]);

  return {
    kind: "glyph",
    sequence,
    missingIndex,
    options,
    answerIndex: options.indexOf(answer),
    explanation: `Shapes repeat every three: ${shapes.join(", ")}. Colours alternate: ${colours.join(", ")}.`,
  };
}

export function generatePuzzle(seed: number, level = 5): PatternPuzzle {
  const rng = createRng(seed);
  // Shape puzzles all use the same idea, so they thin out as levels rise.
  return rng.next() < 0.6 - level * 0.06 ? glyphPuzzle(rng) : numberPuzzle(rng, level);
}

/** Calendar day in UTC, so the puzzle changes at the same moment everywhere. */
export const utcDayKey = (date: Date) => date.toISOString().slice(0, 10);

export const dailyPuzzle = (dayKey: string) => generatePuzzle(seedFromString(`pattern-iq:${dayKey}`));
