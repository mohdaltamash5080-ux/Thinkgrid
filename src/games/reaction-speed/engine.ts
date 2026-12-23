import { blend, type Engine, median, requireLength, speedBetween } from "../core/engine";
import { createRng } from "../core/rng";

const TRIALS = 10;
/** Nobody reacts faster than this, so an earlier press was a guess. */
export const FASTEST_HUMAN_MS = 100;
export const RESPONSE_WINDOW_MS = 1200;

export interface ReactionTrial {
  delayMs: number;
  /** Which of the nine tiles lights up. */
  tile: number;
  /** A decoy should be left alone. */
  decoy: boolean;
}
export interface ReactionRound {
  trials: readonly ReactionTrial[];
}
export interface ReactionMoves {
  /** Milliseconds from the signal to the press. Negative means before it, null means no press. */
  responses: readonly (number | null)[];
}

export type Outcome = "good" | "early" | "missed" | "decoyed" | "held";

export function judge(trial: ReactionTrial, response: number | null): Outcome {
  if (response !== null && response < FASTEST_HUMAN_MS) return "early";
  if (trial.decoy) return response === null ? "held" : "decoyed";
  return response === null || response > RESPONSE_WINDOW_MS ? "missed" : "good";
}

export const engine: Engine<ReactionRound, ReactionRound, ReactionMoves> = {
  version: 1,
  deal(seed, level) {
    const rng = createRng(seed);
    const decoys = level < 4 ? 0 : level < 7 ? 2 : 3;
    const order = rng.shuffle(Array.from({ length: TRIALS }, (_, i) => i < decoys));
    return {
      trials: order.map((decoy) => ({
        // Harder levels vary the wait more, which makes it harder to anticipate.
        delayMs: rng.int(1100, 2000 + level * 250),
        tile: level < 2 ? 4 : rng.int(0, 8),
        decoy,
      })),
    };
  },
  // The browser runs the timing, so it has to know the waits.
  present: (round) => round,
  maxDurationMs: (level) => TRIALS * (2000 + level * 250 + RESPONSE_WINDOW_MS + 1500),

  grade({ trials }, { responses }) {
    requireLength(responses, trials.length);
    const outcomes = trials.map((trial, i) => judge(trial, responses[i]!));
    const reactions = responses.filter((_, i) => outcomes[i] === "good") as number[];
    const correct = outcomes.filter((o) => o === "good" || o === "held").length;
    const typical = median(reactions);
    const durationMs = trials.reduce((sum, t, i) => sum + Math.max(0, t.delayMs + (responses[i] ?? RESPONSE_WINDOW_MS)), 0);
    return {
      accuracy: correct / trials.length,
      // Without one real reaction there is no speed to reward, so sitting still scores nothing.
      quality: typical === undefined ? 0 : blend(correct / trials.length, speedBetween(typical, 220, 700), 0.6),
      durationMs,
      minimumMs: durationMs * 0.95,
      medianReactionMs: typical === undefined ? undefined : Math.round(typical),
    };
  },
};
