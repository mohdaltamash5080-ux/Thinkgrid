"use client";

import { Check, X } from "lucide-react";
import { type ReactNode, useMemo, useState, useSyncExternalStore } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { dailyPuzzle, type PatternPuzzle, utcDayKey } from "@/games/pattern-iq/engine";
import { cn } from "@/lib/utils";
import { Glyph } from "./glyph";

// The page is prerendered, so today's date is only known in the browser.
function subscribeToClock(onChange: () => void) {
  const timer = setInterval(onChange, 30_000);
  return () => clearInterval(timer);
}
const today = () => utcDayKey(new Date());
const unknownOnServer = () => null;

function pieces(puzzle: PatternPuzzle): { sequence: ReactNode[]; options: ReactNode[] } {
  if (puzzle.kind === "number") return { sequence: [...puzzle.sequence], options: [...puzzle.options] };
  return {
    sequence: puzzle.sequence.map((g, i) => <Glyph key={i} glyph={g} />),
    options: puzzle.options.map((g, i) => <Glyph key={i} glyph={g} />),
  };
}

function nextPuzzleTime(day: string) {
  const midnight = new Date(`${day}T00:00:00Z`);
  midnight.setUTCDate(midnight.getUTCDate() + 1);
  return midnight.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

const cell = "flex h-14 items-center justify-center rounded-tile text-lg font-medium tabular-nums sm:h-16 sm:text-xl";

export function DailyPuzzle() {
  const day = useSyncExternalStore(subscribeToClock, today, unknownOnServer);
  return day ? <Puzzle key={day} day={day} /> : <PuzzleSkeleton />;
}

function Puzzle({ day }: { day: string }) {
  const puzzle = useMemo(() => dailyPuzzle(day), [day]);
  const { sequence, options } = useMemo(() => pieces(puzzle), [puzzle]);
  const [choice, setChoice] = useState<number | null>(null);
  const answered = choice !== null;
  const correct = choice === puzzle.answerIndex;

  return (
    <div data-testid="daily-puzzle" data-day={day}>
      <ol aria-label="Sequence" className="grid grid-cols-6 gap-2">
        {sequence.map((piece, i) => {
          const gap = i === puzzle.missingIndex;
          return (
            <li
              key={i}
              className={cn(
                cell,
                !gap && "bg-tile",
                gap && !answered && "border-2 border-dashed border-muted-foreground text-muted-foreground",
                gap && answered && "border-2 border-primary",
              )}
            >
              {gap && !answered ? <span aria-label="missing">?</span> : piece}
            </li>
          );
        })}
      </ol>

      <p id="daily-question" className="mt-8 font-medium">
        Which one fills the gap?
      </p>
      <div role="group" aria-labelledby="daily-question" className="mt-3 grid grid-cols-4 gap-2">
        {options.map((piece, i) => {
          const isAnswer = answered && i === puzzle.answerIndex;
          const isWrongPick = answered && i === choice && !correct;
          return (
            <button
              key={i}
              type="button"
              aria-pressed={choice === i}
              aria-disabled={answered}
              onClick={() => !answered && setChoice(i)}
              className={cn(
                cell,
                "relative border bg-surface transition-colors",
                answered ? "cursor-default" : "hover:border-primary",
                isAnswer && "border-2 border-primary",
                isWrongPick && "border-2 border-danger",
              )}
            >
              {piece}
              {isAnswer && <Check className="absolute top-1 right-1 size-4 text-primary" aria-hidden />}
              {isWrongPick && <X className="absolute top-1 right-1 size-4 text-danger" aria-hidden />}
            </button>
          );
        })}
      </div>

      <div role="status" className="mt-6 min-h-20">
        {answered ? (
          <>
            <p className="font-medium">{correct ? "Correct" : "Not this one"}</p>
            <p className="mt-1 text-muted-foreground">
              {puzzle.explanation} The next puzzle arrives at {nextPuzzleTime(day)}.
            </p>
          </>
        ) : (
          <p className="text-muted-foreground">You get one pick. The rule is explained afterwards.</p>
        )}
      </div>
    </div>
  );
}

function PuzzleSkeleton() {
  return (
    <div role="status" aria-label="Loading today's puzzle">
      <div className="grid grid-cols-6 gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-14 sm:h-16" />
        ))}
      </div>
      <Skeleton className="mt-8 h-6 w-48" />
      <div className="mt-3 grid grid-cols-4 gap-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-14 sm:h-16" />
        ))}
      </div>
      <div className="mt-6 min-h-20" />
    </div>
  );
}
