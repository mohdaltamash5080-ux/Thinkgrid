import { describe, expect, it } from "vitest";
import type { GameId } from "@/config/games";
import { MAX_DIFFICULTY, median, scoreFor, xpForScore } from "./core/engine";
import { engine as nback, isMatch, type NBackRound } from "./dual-n-back/engine";
import { engine as logic, type LogicRound } from "./logic-detective/engine";
import { engine as matrix, type MatrixRound } from "./memory-matrix/round";
import { engine as maths, type MathsRound } from "./mental-maths/engine";
import { engine as pattern, type PatternRound } from "./pattern-iq/round";
import { engine as reaction, judge, type ReactionRound } from "./reaction-speed/engine";
import { engines } from "./registry";
import { engine as stroop, type StroopRound } from "./stroop/engine";
import { conflicts, engine as sudoku, generate, givensFor, solve, type SudokuRound } from "./sudoku/engine";

const levels = Array.from({ length: MAX_DIFFICULTY }, (_, i) => i + 1);
const seeds = [0, 1, 77, 4_294_967_295];
const fill = <T,>(n: number, value: T) => new Array<T>(n).fill(value);

/** For each game: flawless moves, and a player who does nothing. */
const players: Record<GameId, { perfect(round: unknown): unknown; idle(round: unknown): unknown }> = {
  "memory-matrix": {
    perfect: (r) => ({ boards: (r as MatrixRound).boards.map((b) => ({ presses: b.targets, ms: 3000 })) }),
    idle: (r) => ({ boards: (r as MatrixRound).boards.map(() => ({ presses: [], ms: 9000 })) }),
  },
  "pattern-iq": {
    perfect: (r) => ({ answers: (r as PatternRound).puzzles.map((p) => p.answerIndex), ms: 30_000 }),
    idle: () => ({ answers: fill(8, null), ms: 150_000 }),
  },
  stroop: {
    perfect: (r) => ({ answers: (r as StroopRound).trials.map((t) => t.ink), times: fill(20, 500) }),
    idle: (r) => ({ answers: fill(20, null), times: fill(20, (r as StroopRound).limitMs) }),
  },
  "mental-maths": {
    perfect: (r) => ({ answers: (r as MathsRound).questions.map((q) => q.answer), ms: 25_000 }),
    idle: () => ({ answers: fill(12, null), ms: 120_000 }),
  },
  sudoku: {
    perfect: (r) => ({ grid: (r as SudokuRound).solution, hints: [], ms: 200_000 }),
    idle: (r) => ({ grid: (r as SudokuRound).givens, hints: [], ms: 60_000 }),
  },
  "dual-n-back": {
    perfect: (r) => {
      const { positions, letters, n } = r as NBackRound;
      return { position: positions.map((_, i) => isMatch(positions, n, i)), letter: letters.map((_, i) => isMatch(letters, n, i)) };
    },
    idle: (r) => ({ position: fill((r as NBackRound).positions.length, false), letter: fill((r as NBackRound).letters.length, false) }),
  },
  "logic-detective": {
    perfect: (r) => ({ answers: (r as LogicRound).cases.map((c) => c.answerIndex), ms: 90_000 }),
    idle: () => ({ answers: fill(4, null), ms: 480_000 }),
  },
  "reaction-speed": {
    perfect: (r) => ({ responses: (r as ReactionRound).trials.map((t) => (t.decoy ? null : 210)) }),
    idle: () => ({ responses: fill(10, null) }),
  },
};

describe.each(Object.entries(engines))("%s", (id, engine) => {
  const player = players[id as GameId];

  it("deals the same round for the same seed, and different ones otherwise", () => {
    expect(engine.deal(9, 3)).toEqual(engine.deal(9, 3));
    expect(engine.deal(9, 3)).not.toEqual(engine.deal(10, 3));
  });

  it("gives a flawless round full marks, and doing nothing none, on every level", () => {
    for (const level of levels) {
      for (const seed of seeds) {
        const round = engine.deal(seed, level);
        const best = engine.grade(round, player.perfect(round));
        expect(best.accuracy).toBe(1);
        expect(best.quality).toBeCloseTo(1, 5);
        expect(best.durationMs).toBeLessThanOrEqual(engine.maxDurationMs(level));
        expect(best.minimumMs).toBeLessThanOrEqual(best.durationMs);
        expect(engine.grade(round, player.idle(round)).quality).toBe(0);
      }
    }
  });

  it("survives a trip through JSON, as the API sends it", () => {
    const puzzle = engine.present(engine.deal(5, 5));
    expect(JSON.parse(JSON.stringify(puzzle))).toEqual(puzzle);
  });
});

describe("answers stay on the server", () => {
  it.each(["pattern-iq", "logic-detective", "sudoku"] as const)("%s", (id) => {
    const sent = JSON.stringify(engines[id].present(engines[id].deal(3, 4)));
    expect(sent).not.toMatch(/answer|explanation|solution/i);
  });
});

describe("scoring", () => {
  it("runs from 300 on level 1 to 1000 on level 8, and pays no XP for nothing", () => {
    expect([scoreFor(1, 1), scoreFor(8, 1), scoreFor(8, 2), scoreFor(4, 0)]).toEqual([300, 1000, 1000, 0]);
    expect([xpForScore(0), xpForScore(1), xpForScore(1000)]).toEqual([0, 5, 55]);
  });

  it("finds medians", () => {
    expect([median([]), median([3, 1, 2]), median([4, 1, 2, 3])]).toEqual([undefined, 2, 2.5]);
  });

  it("makes random guessing worth nothing on average", () => {
    const round = pattern.deal(1, 1);
    const right = { answers: round.puzzles.map((p, i) => (i < 2 ? p.answerIndex : (p.answerIndex + 1) % 4)), ms: 30_000 };
    expect(pattern.grade(round, right).quality).toBe(0);
  });

  it("refuses moves of the wrong length", () => {
    expect(() => stroop.grade(stroop.deal(1, 1), { answers: [], times: [] })).toThrow(/Expected 20/);
  });
});

describe("memory matrix rounds", () => {
  it("takes a fifth off for a mistake and gives half credit at most for an unfinished board", () => {
    const round = matrix.deal(4, 1);
    const clean = round.boards.map((b) => ({ presses: [...b.targets], ms: 1000 }));
    const wrong = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((t) => !round.boards[0]!.targets.includes(t))!;
    const slip = clean.map((b, i) => (i ? b : { ...b, presses: [wrong, ...b.presses] }));
    expect(matrix.grade(round, { boards: slip }).quality).toBeCloseTo(0.96);
    const stop = clean.map((b, i) => (i ? b : { ...b, presses: b.presses.slice(0, -1) }));
    expect(matrix.grade(round, { boards: stop }).quality).toBeCloseTo((4 + (2 / 3) * 0.5) / 5);
  });
});

describe("stroop", () => {
  it("never repeats an ink, and mixes conflicts with a few matches", () => {
    for (const level of levels) {
      const { trials } = stroop.deal(level * 31, level);
      trials.forEach((t, i) => i && expect(t.ink).not.toBe(trials[i - 1]!.ink));
      const matching = trials.filter((t) => t.ink === t.word).length;
      expect(matching).toBeGreaterThanOrEqual(2);
      expect(matching).toBeLessThanOrEqual(6);
    }
  });
});

describe("mental maths", () => {
  /** Works each question out again from its text. */
  function evaluate(prompt: string, x: number): boolean {
    const text = prompt.replace("?", String(x)).replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-")
      .replace(/(\d+)% of (\d+)/, "$1 * $2 / 100").replace(/(\d+)\/(\d+) of (\d+)/, "$1 * $3 / $2");
    const [left, right] = text.split("=");
    const value = Function(`return ${left}`)() as number;
    return right ? value === Number(right) : value === x;
  }

  it("has a whole, non-negative answer that matches the text of every question", () => {
    for (const level of levels) {
      for (let seed = 0; seed < 150; seed++) {
        const { questions } = maths.deal(seed, level);
        expect(new Set(questions.map((q) => q.prompt)).size).toBe(12);
        for (const { prompt, answer } of questions) {
          expect(Number.isInteger(answer) && answer >= 0, prompt).toBe(true);
          expect(evaluate(prompt, answer), `${prompt} is ${answer}`).toBe(true);
        }
      }
    }
  });
});

describe("sudoku", () => {
  it("makes puzzles with exactly one solution, near the number of clues for the level", () => {
    for (const level of levels) {
      for (let seed = 0; seed < 6; seed++) {
        const { givens, solution } = generate(seed, givensFor(level));
        expect(solve(givens, 2)).toEqual([solution]);
        expect(conflicts(solution).size).toBe(0);
        const count = givens.filter(Boolean).length;
        expect(count).toBeGreaterThanOrEqual(givensFor(level));
        expect(count).toBeLessThanOrEqual(givensFor(level) + 3);
      }
    }
  });

  it("solves a published hard puzzle and rejects a broken grid", () => {
    const hard = [..."8..........36......7..9.2...5...7.......457.....1...3...1....68..85...1..9....4.."].map((c) => Number(c) || 0);
    const [answer] = solve(hard, 2);
    expect(solve(hard, 2)).toHaveLength(1);
    expect(conflicts(answer!).size).toBe(0);
    expect(solve([5, 5, ...fill(79, 0)])).toEqual([]);
  });

  it("finds clashes in rows, columns and boxes", () => {
    const grid = fill(81, 0);
    grid[0] = grid[8] = 1; // row
    grid[1] = grid[73] = 2; // column
    grid[30] = grid[40] = 3; // box
    grid[20] = 9;
    expect([...conflicts(grid)].sort((a, b) => a - b)).toEqual([0, 1, 8, 30, 40, 73]);
  });

  it("charges for hints and refuses changed clues", () => {
    const round = sudoku.deal(2, 1);
    const blank = round.givens.indexOf(0);
    const full = { grid: round.solution, ms: 1000 };
    expect(sudoku.grade(round, { ...full, hints: [blank] }).quality).toBeLessThan(0.97);
    const all = round.givens.flatMap((v, i) => (v ? [] : [i]));
    expect(sudoku.grade(round, { ...full, hints: all }).quality).toBe(0);
    const given = round.givens.findIndex(Boolean);
    const edited = round.solution.map((v, i) => (i === given ? (v % 9) + 1 : v));
    expect(() => sudoku.grade(round, { grid: edited, hints: [], ms: 1 })).toThrow(/printed/);
  });
});

describe("dual n-back", () => {
  it("has exactly six matches in each stream", () => {
    for (const level of levels) {
      const { positions, letters, n } = nback.deal(level, level);
      for (const s of [positions, letters]) expect(s.filter((_, i) => isMatch(s, n, i))).toHaveLength(6);
    }
  });

  it("gives nothing for calling every step a match", () => {
    const round = nback.deal(1, 3);
    const all = fill(round.positions.length, true);
    expect(nback.grade(round, { position: all, letter: all }).quality).toBe(0);
  });
});

describe("reaction speed", () => {
  const go = { delayMs: 1000, tile: 0, decoy: false };
  it("tells early, good, late and decoy presses apart", () => {
    expect([-50, 99, 100, 1200, 1201, null].map((r) => judge(go, r))).toEqual(["early", "early", "good", "good", "missed", "missed"]);
    expect([null, 300, -10].map((r) => judge({ ...go, decoy: true }, r))).toEqual(["held", "decoyed", "early"]);
  });

  it("adds decoys only from level 4", () => {
    expect(levels.map((l) => reaction.deal(1, l).trials.filter((t) => t.decoy).length)).toEqual([0, 0, 0, 2, 2, 2, 3, 3]);
  });
});

describe("logic detective", () => {
  /** An independent solver that reads the clue text, sharing no code with the generator. */
  function solveFromText(intro: string, clues: readonly string[], people: readonly string[]) {
    const list = (label: string) =>
      new RegExp(`The ${label} were the ([^.]+)\\.`).exec(intro)![1]!.split(/, | and /);
    const [rooms, items] = [list("rooms"), list("items")];
    const orders = (xs: readonly string[]): string[][] =>
      xs.length ? xs.flatMap((x) => orders(xs.filter((y) => y !== x)).map((rest) => [x, ...rest])) : [[]];
    const holds = (clue: string, room: string[], item: string[]) => {
      const who = (name: string) => people.indexOf(name);
      let m = /^Either (\w+) or (\w+) (was in|had) the (.+)\.$/.exec(clue);
      if (m) {
        const source = m[3] === "had" ? item : room;
        return source[who(m[1]!)] === m[4] || source[who(m[2]!)] === m[4];
      }
      m = /^The (.+) was (not )?in the (.+)\.$/.exec(clue);
      if (m) return (room[item.indexOf(m[1]!)] === m[3]) !== Boolean(m[2]);
      m = /^(\w+) was (not )?in the (.+)\.$/.exec(clue);
      if (m) return (room[who(m[1]!)] === m[3]) !== Boolean(m[2]);
      m = /^(\w+) (had|did not have) the (.+)\.$/.exec(clue)!;
      return (item[who(m[1]!)] === m[3]) === (m[2] === "had");
    };
    return orders(rooms).flatMap((room) =>
      orders(items).filter((item) => clues.every((c) => holds(c, room, item))).map((item) => ({ room, item })),
    );
  }

  it("has one answer that follows from the clues as written, and never states it outright", () => {
    for (const level of [1, 3, 5, 7, 8]) {
      for (let seed = 0; seed < (level > 6 ? 1 : 12); seed++) {
        for (const c of logic.deal(seed, level).cases) {
          const worlds = solveFromText(c.intro, c.clues, c.options);
          expect(worlds, c.clues.join(" ")).toHaveLength(1);
          const thing = /Who had the (.+)\?/.exec(c.question)![1]!;
          expect(worlds[0]!.item.indexOf(thing)).toBe(c.answerIndex);
          const conclusion = `${c.options[c.answerIndex]} had the ${thing}`;
          expect(c.clues).not.toContain(`${conclusion}.`);
          expect(c.explanation.join(" ")).toContain(conclusion);
        }
      }
    }
  });
});
