import { blend, type Engine, requireLength, speedBetween } from "../core/engine";
import { createRng, type Rng } from "../core/rng";

const QUESTIONS = 12;
export const MATHS_LIMIT_MS = 120_000;

export interface MathsQuestion {
  prompt: string;
  answer: number;
}
export interface MathsRound {
  questions: readonly MathsQuestion[];
}
export interface MathsMoves {
  answers: readonly (number | null)[];
  ms: number;
}

type Maker = (rng: Rng) => MathsQuestion;

const add = (max: number): Maker => (rng) => {
  const [a, b] = [rng.int(2, max), rng.int(2, max)];
  return { prompt: `${a} + ${b}`, answer: a + b };
};
const subtract = (max: number): Maker => (rng) => {
  const [b, rest] = [rng.int(2, max >> 1), rng.int(1, max >> 1)];
  return { prompt: `${b + rest} − ${b}`, answer: rest };
};
const multiply = (aMin: number, aMax: number, bMin: number, bMax: number): Maker => (rng) => {
  const [a, b] = [rng.int(aMin, aMax), rng.int(bMin, bMax)];
  return { prompt: `${a} × ${b}`, answer: a * b };
};
const divide: Maker = (rng) => {
  const [a, b] = [rng.int(3, 12), rng.int(3, 12)];
  return { prompt: `${a * b} ÷ ${a}`, answer: b };
};
const missingFactor: Maker = (rng) => {
  const [a, b] = [rng.int(3, 12), rng.int(3, 12)];
  return { prompt: `? × ${a} = ${a * b}`, answer: b };
};
const twoStep: Maker = (rng) => {
  const [a, b] = [rng.int(3, 12), rng.int(3, 9)];
  const c = rng.int(2, a * b - 1);
  return rng.next() < 0.5
    ? { prompt: `${a} × ${b} − ${c}`, answer: a * b - c }
    : { prompt: `${c} + ${a} × ${b}`, answer: c + a * b };
};
const percentage: Maker = (rng) => {
  const percent = rng.pick([5, 10, 15, 20, 25, 30, 40, 60, 75]);
  const whole = rng.int(2, 15) * 20;
  return { prompt: `${percent}% of ${whole}`, answer: (percent * whole) / 100 };
};
const fraction: Maker = (rng) => {
  const bottom = rng.int(3, 9);
  const top = rng.int(2, bottom - 1);
  const unit = rng.int(4, 15);
  return { prompt: `${top}/${bottom} of ${bottom * unit}`, answer: top * unit };
};
const equation: Maker = (rng) => {
  const [a, x, c] = [rng.int(3, 9), rng.int(3, 15), rng.int(2, 30)];
  return { prompt: `${a} × ? + ${c} = ${a * x + c}`, answer: x };
};

const makers: readonly (readonly Maker[])[] = [
  [add(12), subtract(20)],
  [add(50), subtract(100)],
  [add(90), multiply(2, 10, 2, 10), subtract(120)],
  [multiply(3, 12, 3, 12), divide, missingFactor],
  [multiply(12, 40, 3, 9), divide, twoStep, missingFactor],
  [twoStep, percentage, multiply(13, 60, 4, 9)],
  [percentage, equation, multiply(11, 19, 11, 19), twoStep],
  [equation, fraction, percentage, multiply(13, 29, 12, 19)],
];

export const engine: Engine<MathsRound, MathsRound, MathsMoves> = {
  version: 1,
  deal(seed, level) {
    const rng = createRng(seed);
    const questions = new Map<string, MathsQuestion>();
    while (questions.size < QUESTIONS) {
      const question = rng.pick(makers[level - 1]!)(rng);
      questions.set(question.prompt, question);
    }
    return { questions: [...questions.values()] };
  },
  // Any calculator has the answers, so they go along to give instant feedback.
  present: (round) => round,
  maxDurationMs: () => MATHS_LIMIT_MS,

  grade({ questions }, { answers, ms }) {
    requireLength(answers, questions.length);
    const right = questions.filter((q, i) => answers[i] === q.answer).length;
    return {
      accuracy: right / questions.length,
      quality: blend(right / questions.length, speedBetween(ms, 30_000, MATHS_LIMIT_MS), 0.35),
      durationMs: ms,
      minimumMs: answers.filter((a) => a !== null).length * 300,
    };
  },
};
