import { blend, type Engine, InvalidMoves, requireLength, speedBetween } from "../core/engine";
import { createRng, type Rng } from "../core/rng";

/** 81 cells, row by row. 0 is empty. */
export type Grid = readonly number[];

export interface SudokuRound {
  givens: Grid;
  solution: Grid;
  parMs: number;
}
export interface SudokuPuzzle {
  givens: Grid;
}
export interface SudokuMoves {
  grid: Grid;
  /** Cells filled in by a hint. */
  hints: readonly number[];
  ms: number;
}

export const SUDOKU_LIMIT_MS = 45 * 60_000;
const ALL = 0b1111111110;

export const rowOf = (cell: number) => Math.floor(cell / 9);
export const columnOf = (cell: number) => cell % 9;
export const boxOf = (cell: number) => Math.floor(rowOf(cell) / 3) * 3 + Math.floor(columnOf(cell) / 3);
const sharesUnit = (a: number, b: number) => rowOf(a) === rowOf(b) || columnOf(a) === columnOf(b) || boxOf(a) === boxOf(b);

function bitCount(n: number): number {
  let count = 0;
  for (let rest = n; rest; rest &= rest - 1) count++;
  return count;
}

/**
 * Backtracking search that always fills the cell with the fewest candidates.
 * Returns up to `limit` solutions, so asking for two tells you whether one is unique.
 */
export function solve(grid: Grid, limit = 1, rng?: Rng): Grid[] {
  const cells = [...grid];
  const rows = new Array<number>(9).fill(0);
  const columns = new Array<number>(9).fill(0);
  const boxes = new Array<number>(9).fill(0);
  const solutions: Grid[] = [];

  const flip = (cell: number, bit: number) => {
    rows[rowOf(cell)]! ^= bit;
    columns[columnOf(cell)]! ^= bit;
    boxes[boxOf(cell)]! ^= bit;
  };
  const candidates = (cell: number) => ALL & ~(rows[rowOf(cell)]! | columns[columnOf(cell)]! | boxes[boxOf(cell)]!);

  for (let cell = 0; cell < 81; cell++) {
    const value = cells[cell]!;
    if (!value) continue;
    if (!(candidates(cell) & (1 << value))) return [];
    flip(cell, 1 << value);
  }

  const search = (): boolean => {
    let best = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let cell = 0; cell < 81 && bestCount > 1; cell++) {
      if (cells[cell]) continue;
      const mask = candidates(cell);
      const count = bitCount(mask);
      if (count < bestCount) [best, bestMask, bestCount] = [cell, mask, count];
    }
    if (best < 0) return solutions.push([...cells]) >= limit;
    const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => bestMask & (1 << d));
    for (const digit of rng ? rng.shuffle(digits) : digits) {
      cells[best] = digit;
      flip(best, 1 << digit);
      const done = search();
      flip(best, 1 << digit);
      cells[best] = 0;
      if (done) return true;
    }
    return false;
  };
  search();
  return solutions;
}

/** Cells that break the rules because the same digit is already in their row, column or box. */
export function conflicts(grid: Grid): Set<number> {
  const bad = new Set<number>();
  for (let a = 0; a < 81; a++) {
    for (let b = a + 1; b < 81; b++) {
      if (grid[a] && grid[a] === grid[b] && sharesUnit(a, b)) bad.add(a).add(b);
    }
  }
  return bad;
}

/** Empties cells in random order, keeping each removal only if one solution remains. */
export function generate(seed: number, targetGivens: number): { givens: Grid; solution: Grid } {
  const rng = createRng(seed);
  const solution = solve(new Array<number>(81).fill(0), 1, rng)[0]!;
  const givens = [...solution];
  let left = 81;
  for (const cell of rng.shuffle(givens.map((_, i) => i))) {
    if (left <= targetGivens) break;
    const value = givens[cell]!;
    givens[cell] = 0;
    if (solve(givens, 2).length === 1) left--;
    else givens[cell] = value;
  }
  return { givens, solution };
}

export const givensFor = (level: number) => 49 - level * 3;

export const engine: Engine<SudokuRound, SudokuPuzzle, SudokuMoves> = {
  version: 1,
  deal: (seed, level) => ({ ...generate(seed, givensFor(level)), parMs: (3 + level * 1.5) * 60_000 }),
  present: ({ givens }) => ({ givens }),
  maxDurationMs: () => SUDOKU_LIMIT_MS,

  grade({ givens, solution, parMs }, { grid, hints, ms }) {
    requireLength(grid, 81);
    if (givens.some((value, cell) => value && grid[cell] !== value)) throw new InvalidMoves("A printed number was changed");
    const hinted = new Set(hints);
    const own = givens.flatMap((value, cell) => (value || hinted.has(cell) ? [] : [cell]));
    const right = own.filter((cell) => grid[cell] === solution[cell]).length;
    const blanks = givens.filter((value) => !value).length;
    const solved = grid.every((value, cell) => value === solution[cell]);
    // Each hint costs its own cell and a little more. An unfinished grid earns up to 40%.
    const share = right / blanks;
    const correctness = solved ? share * Math.max(0, 1 - hinted.size * 0.03) : share * 0.4;
    return {
      accuracy: own.length ? right / own.length : 0,
      quality: blend(correctness, speedBetween(ms, parMs, parMs * 3), 0.3),
      durationMs: ms,
      minimumMs: grid.filter((value, cell) => value && !givens[cell]).length * 250,
    };
  },
};
