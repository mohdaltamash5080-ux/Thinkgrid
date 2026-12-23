import { blend, type Engine, guessAdjusted, median, requireLength, speedBetween } from "../core/engine";
import { createRng } from "../core/rng";

export const INKS = ["red", "green", "blue", "yellow"] as const;
const TRIALS = 20;

export interface StroopTrial {
  /** Index into INKS of the word that is spelled out. */
  word: number;
  /** Index into INKS of the colour it is printed in, which is the answer. */
  ink: number;
}
export interface StroopRound {
  trials: readonly StroopTrial[];
  /** Time allowed for each word. */
  limitMs: number;
}
export interface StroopMoves {
  answers: readonly (number | null)[];
  times: readonly number[];
}

export const stroopLimitMs = (level: number) => 3200 - level * 250;

export const engine: Engine<StroopRound, StroopRound, StroopMoves> = {
  version: 1,
  deal(seed, level) {
    const rng = createRng(seed);
    // Some words match their ink, or players could ignore the word completely.
    const matching = Math.max(2, 7 - Math.ceil(level / 2));
    const conflict = rng.shuffle(Array.from({ length: TRIALS }, (_, i) => i >= matching));
    const trials: StroopTrial[] = [];
    for (const conflicting of conflict) {
      // The same ink twice running can be answered by just pressing again.
      const ink = rng.pick([0, 1, 2, 3].filter((c) => c !== trials.at(-1)?.ink));
      trials.push({ ink, word: conflicting ? rng.pick([0, 1, 2, 3].filter((c) => c !== ink)) : ink });
    }
    return { trials, limitMs: stroopLimitMs(level) };
  },
  // The ink is on screen, so sending it gives nothing away.
  present: (round) => round,
  maxDurationMs: (level) => TRIALS * (stroopLimitMs(level) + 500),

  grade({ trials, limitMs }, { answers, times }) {
    requireLength(answers, trials.length);
    requireLength(times, trials.length);
    const right = trials.flatMap((t, i) => (answers[i] === t.ink ? [times[i]!] : []));
    const answered = answers.filter((a) => a !== null).length;
    const typical = median(right);
    const durationMs = times.reduce((sum, t) => sum + Math.min(t, limitMs), 0);
    return {
      accuracy: right.length / trials.length,
      quality: blend(
        guessAdjusted(right.length, answered - right.length, trials.length, INKS.length),
        speedBetween(typical ?? limitMs, 550, limitMs),
        0.4,
      ),
      durationMs,
      minimumMs: Math.max(durationMs, answered * 150),
      medianReactionMs: typical === undefined ? undefined : Math.round(typical),
    };
  },
};
