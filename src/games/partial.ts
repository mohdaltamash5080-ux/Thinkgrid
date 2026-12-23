import type { GameId } from "@/config/games";
import { InvalidMoves } from "./core/engine";
import { LOGIC_LIMIT_MS } from "./logic-detective/engine";
import { MATHS_LIMIT_MS } from "./mental-maths/engine";
import { PATTERN_LIMIT_MS } from "./pattern-iq/round";

/**
 * Live matches score a round while it is still being played. The answers so far
 * are topped up to a full set that earns nothing extra, then graded as usual.
 */

/** Sudoku is left out: one player could keep the others waiting for half an hour. */
export const liveGameIds = [
  "memory-matrix", "pattern-iq", "stroop", "mental-maths", "dual-n-back", "logic-detective", "reaction-speed",
] as const satisfies readonly GameId[];
export type LiveGameId = (typeof liveGameIds)[number];
export const isLiveGame = (id: string): id is LiveGameId => (liveGameIds as readonly string[]).includes(id);

/** Answers so far: one list for each kind of input the game has. */
export type Progress = Record<string, readonly unknown[]>;

interface Shape {
  /** Each list, and what stands in for an entry that hasn't been given. */
  lists: Record<string, unknown>;
  /** For games with one clock. Unfinished rounds get no credit for speed. */
  limitMs?: number;
  /** Whether time passes at a pace the player can't change, so progress can be checked against the clock. */
  paced?: boolean;
}

const shapes: Record<LiveGameId, Shape> = {
  "memory-matrix": { lists: { boards: { presses: [], ms: 0 } }, paced: true },
  "pattern-iq": { lists: { answers: null }, limitMs: PATTERN_LIMIT_MS },
  stroop: { lists: { answers: null, times: 0 } },
  "mental-maths": { lists: { answers: null }, limitMs: MATHS_LIMIT_MS },
  "dual-n-back": { lists: { position: false, letter: false }, paced: true },
  "logic-detective": { lists: { answers: null }, limitMs: LOGIC_LIMIT_MS },
  // A press before the signal. Leaving these empty would give credit for decoys not yet seen.
  "reaction-speed": { lists: { responses: -1 }, paced: true },
};

/** How many steps the round has. Every game deals exactly one list of them. */
export function totalSteps(game: LiveGameId, round: unknown): number {
  const deal = round as Record<string, readonly unknown[]>;
  const list = { "memory-matrix": deal.boards, "pattern-iq": deal.puzzles, stroop: deal.trials, "mental-maths": deal.questions,
    "dual-n-back": deal.positions, "logic-detective": deal.cases, "reaction-speed": deal.trials }[game];
  return list!.length;
}

/** Keeps only the lists this game has, and checks that they agree on how far the player is. */
export function readProgress(game: LiveGameId, moves: unknown, total: number): { count: number; progress: Progress } {
  const given = (moves ?? {}) as Record<string, unknown>;
  const names = Object.keys(shapes[game].lists);
  const progress = Object.fromEntries(names.map((name) => [name, given[name]]));
  const lengths = new Set(names.map((name) => (Array.isArray(given[name]) ? (given[name] as unknown[]).length : -1)));
  const [count] = lengths;
  if (lengths.size !== 1 || count === undefined || count < 0 || count > total) throw new InvalidMoves("Progress doesn't fit this round");
  return { count, progress: progress as Progress };
}

export function fillMoves(game: LiveGameId, progress: Progress, total: number): unknown {
  const { lists, limitMs } = shapes[game];
  const filled = Object.entries(lists).map(([name, blank]) => {
    const given = progress[name] ?? [];
    return [name, [...given, ...new Array<unknown>(total - given.length).fill(blank)]];
  });
  return { ...Object.fromEntries(filled), ...(limitMs !== undefined && { ms: limitMs }) };
}

/** Equal in content. Postgres returns object keys in its own order, so text can't be compared. */
function same(a: unknown, b: unknown): boolean {
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return a === b;
  const [x, y] = [Object.entries(a), b as Record<string, unknown>];
  return x.length === Object.keys(b).length && x.every(([key, value]) => same(value, y[key]));
}

/** Whether `later` still begins with everything in `earlier`. Answers can be added, never changed. */
export const extendsProgress = (earlier: Progress, later: Progress) =>
  Object.entries(earlier).every(([name, list]) => same(later[name]?.slice(0, list.length), list));

/** The least time these answers could have taken, given the same figure for a whole round. */
export const partialMinimum = (game: LiveGameId, wholeMs: number, count: number, total: number) =>
  // Steps differ in length, so a little slack.
  shapes[game].paced ? wholeMs * (count / total) * 0.6 : wholeMs;
