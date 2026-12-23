"use client";

import { Eraser, Lightbulb, Pencil } from "lucide-react";
import { type KeyboardEvent, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { boxOf, columnOf, conflicts, rowOf, solve, SUDOKU_LIMIT_MS, type SudokuMoves, type SudokuPuzzle } from "@/games/sudoku/engine";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useStopwatch, useTimeLimit } from "./hooks";
import { Hud } from "./hud";
import type { PlayProps } from "./types";

const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
const steps: Record<string, number> = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 };

export default function SudokuPlay({ puzzle, onFinish }: PlayProps<SudokuPuzzle, SudokuMoves>) {
  const { givens } = puzzle;
  const [grid, setGrid] = useState<readonly number[]>(givens);
  const [notes, setNotes] = useState<Readonly<Record<number, readonly number[]>>>({});
  const [hints, setHints] = useState<readonly number[]>([]);
  const [selected, setSelected] = useState(() => givens.indexOf(0));
  const [noting, setNoting] = useState(false);
  const cells = useRef<HTMLDivElement>(null);
  const elapsed = useStopwatch();
  const bad = useMemo(() => conflicts(grid), [grid]);

  const finish = (final = grid, used = hints) => onFinish({ grid: final, hints: used, ms: Math.min(SUDOKU_LIMIT_MS, elapsed()) });
  const leftMs = useTimeLimit(SUDOKU_LIMIT_MS, () => finish());

  const locked = (cell: number) => givens[cell] !== 0 || hints.includes(cell);

  const write = (cell: number, value: number, used = hints) => {
    const next = grid.with(cell, value);
    setGrid(next);
    // One solution means a full grid without clashes is the solution.
    if (next.every(Boolean) && conflicts(next).size === 0) finish(next, used);
  };

  const enter = (value: number) => {
    if (locked(selected)) return;
    if (noting && value) {
      const now = notes[selected] ?? [];
      setNotes({ ...notes, [selected]: now.includes(value) ? now.filter((n) => n !== value) : [...now, value] });
      if (grid[selected]) write(selected, 0);
      return;
    }
    if (!value) setNotes({ ...notes, [selected]: [] });
    write(selected, grid[selected] === value ? 0 : value);
  };

  const hint = () => {
    const cell = !locked(selected) ? selected : grid.findIndex((value, i) => !value && !locked(i));
    if (cell < 0) return;
    const answer = solve(givens)[0]![cell]!;
    const used = [...hints, cell];
    setHints(used);
    setSelected(cell);
    write(cell, answer, used);
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const step = steps[event.key];
    if (step !== undefined) {
      event.preventDefault();
      const next = selected + step;
      const wraps = Math.abs(step) === 1 && rowOf(next) !== rowOf(selected);
      if (next < 0 || next > 80 || wraps) return;
      setSelected(next);
      cells.current?.querySelector<HTMLElement>(`[data-cell="${next}"]`)?.focus();
    } else if (/^[1-9]$/.test(event.key)) enter(Number(event.key));
    else if (event.key === "Backspace" || event.key === "Delete" || event.key === "0") enter(0);
    else if (event.key.toLowerCase() === "n") setNoting(!noting);
  };

  const left = grid.filter((value) => !value).length;
  const status = left === 0 ? "The grid is full, but some numbers clash." : `${left} cells left${hints.length ? `, ${hints.length} from hints` : ""}`;

  return (
    <div className="mx-auto grid max-w-[27rem] gap-4 sm:gap-8 lg:max-w-4xl lg:grid-cols-[1fr_16rem] lg:gap-14">
      <div className="board mx-auto w-full [--around:19rem] lg:mx-0">
        <Hud progress={<span role="status">{status}</span>} />
        <div ref={cells} role="group" aria-label="Sudoku grid" onKeyDown={onKey} className="grid grid-cols-9 border-2 border-muted-foreground">
          {grid.map((value, cell) => {
            const near = rowOf(cell) === rowOf(selected) || columnOf(cell) === columnOf(selected) || boxOf(cell) === boxOf(selected);
            const same = value !== 0 && value === grid[selected];
            const given = givens[cell] !== 0;
            const pencilled = notes[cell] ?? [];
            return (
              <button
                key={cell}
                type="button"
                data-cell={cell}
                tabIndex={cell === selected ? 0 : -1}
                aria-label={`Row ${rowOf(cell) + 1}, column ${columnOf(cell) + 1}, ${value || (pencilled.length ? `notes ${[...pencilled].sort().join(" ")}` : "empty")}${given ? ", given" : ""}${bad.has(cell) ? ", clashes" : ""}`}
                aria-current={cell === selected}
                onClick={() => setSelected(cell)}
                className={cn(
                  "relative flex aspect-square items-center justify-center text-lg tabular-nums sm:text-2xl",
                  columnOf(cell) < 8 && (columnOf(cell) % 3 === 2 ? "border-r-2 border-r-muted-foreground" : "border-r"),
                  rowOf(cell) < 8 && (rowOf(cell) % 3 === 2 ? "border-b-2 border-b-muted-foreground" : "border-b"),
                  near && "bg-surface",
                  same && "bg-tile-hover",
                  given ? "font-semibold" : hints.includes(cell) ? "text-signal" : "text-primary-text",
                  bad.has(cell) && "text-danger underline decoration-2 underline-offset-4",
                  cell === selected && "z-10 outline-2 -outline-offset-2 outline-primary",
                )}
              >
                {value || (
                  <span aria-hidden className="grid size-full grid-cols-3 place-items-center p-0.5 text-[0.5rem] leading-none text-muted-foreground sm:text-[0.6875rem]">
                    {digits.map((n) => (
                      <span key={n}>{pencilled.includes(n) ? n : ""}</span>
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p role="timer" aria-label="Time played" className="mb-4 text-muted-foreground tabular-nums max-lg:hidden">
          {formatClock(Math.max(0, SUDOKU_LIMIT_MS - leftMs))}
        </p>
        <div role="group" aria-label="Numbers" className="grid grid-cols-9 gap-1.5 lg:grid-cols-3 lg:gap-2">
          {digits.map((n) => {
            const used = grid.filter((value) => value === n).length >= 9;
            return (
              <button
                key={n}
                type="button"
                onClick={() => enter(n)}
                aria-label={used ? `${n}, all placed` : String(n)}
                className={cn("h-12 rounded-tile bg-tile text-xl font-medium tabular-nums hover:bg-tile-hover lg:h-16", used && "text-muted-foreground line-through")}
              >
                {n}
              </button>
            );
          })}
        </div>
        <div className="mt-2 grid grid-cols-3 sm:mt-4 gap-2 lg:grid-cols-1">
          <Button variant="outline" aria-pressed={noting} onClick={() => setNoting(!noting)} className="aria-pressed:border-primary aria-pressed:bg-tile">
            <Pencil aria-hidden /> Notes {noting ? "on" : "off"}
          </Button>
          <Button variant="outline" onClick={() => enter(0)}>
            <Eraser aria-hidden /> Erase
          </Button>
          <Button variant="outline" onClick={hint}>
            <Lightbulb aria-hidden /> Hint
          </Button>
        </div>
        <Button variant="ghost" onClick={() => finish()} className="mt-1 w-full">
          Finish early
        </Button>
      </div>
    </div>
  );
}
