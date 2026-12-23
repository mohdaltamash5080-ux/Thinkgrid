import { describe, expect, it } from "vitest";
import { MAX_DIFFICULTY } from "./core/engine";
import type { NBackRound } from "./dual-n-back/engine";
import type { LogicRound } from "./logic-detective/engine";
import type { MatrixRound } from "./memory-matrix/round";
import type { MathsRound } from "./mental-maths/engine";
import { extendsProgress, fillMoves, liveGameIds, type LiveGameId, partialMinimum, readProgress, totalSteps } from "./partial";
import type { PatternRound } from "./pattern-iq/round";
import type { ReactionRound } from "./reaction-speed/engine";
import { engines } from "./registry";
import type { StroopRound } from "./stroop/engine";
import { isMatch } from "./dual-n-back/engine";

/** Flawless answers for the first `count` steps, as the screens report them. */
const good: Record<LiveGameId, (round: never, count: number) => Record<string, unknown[]>> = {
  "memory-matrix": (r: MatrixRound, n) => ({ boards: r.boards.slice(0, n).map((b) => ({ presses: [...b.targets], ms: 3000 })) }),
  "pattern-iq": (r: PatternRound, n) => ({ answers: r.puzzles.slice(0, n).map((p) => p.answerIndex) }),
  stroop: (r: StroopRound, n) => ({ answers: r.trials.slice(0, n).map((t) => t.ink), times: r.trials.slice(0, n).map(() => 600) }),
  "mental-maths": (r: MathsRound, n) => ({ answers: r.questions.slice(0, n).map((q) => q.answer) }),
  "dual-n-back": (r: NBackRound, n) => ({
    position: r.positions.slice(0, n).map((_, i) => isMatch(r.positions, r.n, i)),
    letter: r.letters.slice(0, n).map((_, i) => isMatch(r.letters, r.n, i)),
  }),
  "logic-detective": (r: LogicRound, n) => ({ answers: r.cases.slice(0, n).map((c) => c.answerIndex) }),
  "reaction-speed": (r: ReactionRound, n) => ({ responses: r.trials.slice(0, n).map((t) => (t.decoy ? null : 250)) }),
};

describe.each(liveGameIds)("%s, scored as it is played", (game) => {
  const engine = engines[game];
  const quality = (seed: number, level: number, count: number) => {
    const round = engine.deal(seed, level);
    const total = totalSteps(game, round);
    const { progress } = readProgress(game, good[game](round as never, Math.min(count, total)), total);
    return engine.grade(round, fillMoves(game, progress, total));
  };

  it("starts at nothing, and climbs with good answers", () => {
    for (const level of [1, 4, MAX_DIFFICULTY]) {
      for (let seed = 0; seed < 8; seed++) {
        const total = totalSteps(game, engine.deal(seed, level));
        expect(quality(seed, level, 0).quality).toBe(0);
        let last = 0;
        for (let count = 1; count <= total; count++) {
          const now = quality(seed, level, count).quality;
          expect(now).toBeGreaterThanOrEqual(last - 1e-9);
          last = now;
        }
        expect(last).toBeGreaterThan(0.5);
      }
    }
  });

  it("believes an honest pace, and not a whole round at once", () => {
    const level = 4;
    const round = engine.deal(1, level);
    const total = totalSteps(game, round);
    const { minimumMs } = quality(1, level, total);
    expect(partialMinimum(game, minimumMs, total, total)).toBeGreaterThan(1500);
    expect(partialMinimum(game, minimumMs, 1, total)).toBeLessThanOrEqual(minimumMs);
  });
});

describe("locked answers", () => {
  it("can be added to but not changed, whatever order the keys come back in", () => {
    const first = { boards: [{ presses: [1, 2], ms: 5.25 }] };
    expect(extendsProgress({ boards: [{ ms: 5.25, presses: [1, 2] }] }, { boards: [...first.boards, { presses: [], ms: 1 }] })).toBe(true);
    expect(extendsProgress(first, { boards: [{ presses: [1, 3], ms: 5.25 }] })).toBe(false);
    expect(extendsProgress(first, { boards: [] })).toBe(false);
    expect(extendsProgress({}, first)).toBe(true);
    expect(extendsProgress({ answers: [null] }, { answers: [0] })).toBe(false);
  });

  it("must fit the game", () => {
    expect(() => readProgress("stroop", { answers: [1], times: [] }, 20)).toThrow();
    expect(() => readProgress("stroop", { answers: [1] }, 20)).toThrow();
    expect(() => readProgress("pattern-iq", { answers: new Array(9).fill(0) }, 8)).toThrow();
    expect(() => readProgress("pattern-iq", null, 8)).toThrow();
    expect(readProgress("pattern-iq", { answers: [1], extra: 5 }, 8)).toEqual({ count: 1, progress: { answers: [1] } });
  });
});
