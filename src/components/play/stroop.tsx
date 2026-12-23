"use client";

import { useRef, useState } from "react";
import { INKS, type StroopMoves, type StroopRound } from "@/games/stroop/engine";
import { cn } from "@/lib/utils";
import { useKeys, useStopwatch, useTimeLimit } from "./hooks";
import { Hud } from "./hud";
import type { PlayProps } from "./types";

const inkText = ["text-ink-red", "text-ink-green", "text-ink-blue", "text-ink-yellow"] as const;

export default function StroopPlay({ puzzle, onFinish, onProgress }: PlayProps<StroopRound, StroopMoves>) {
  const { trials, limitMs } = puzzle;
  const [index, setIndex] = useState(0);
  const [right, setRight] = useState<boolean | null>(null);
  const answers = useRef<(number | null)[]>([]);
  const times = useRef<number[]>([]);

  const answer = (choice: number | null, ms: number) => {
    if (answers.current.length !== index) return;
    answers.current.push(choice);
    times.current.push(Math.min(limitMs, ms));
    setRight(choice === trials[index]!.ink);
    if (answers.current.length === trials.length) onFinish({ answers: answers.current, times: times.current });
    else {
      setIndex(answers.current.length);
      onProgress?.({ answers: [...answers.current], times: [...times.current] });
    }
  };

  return (
    <Trial
      key={index}
      trial={trials[index]!}
      limitMs={limitMs}
      progress={`Word ${index + 1} of ${trials.length}`}
      feedback={right === null ? "" : right ? "Correct" : "Missed that one"}
      onAnswer={answer}
    />
  );
}

interface TrialProps {
  trial: StroopRound["trials"][number];
  limitMs: number;
  progress: string;
  feedback: string;
  onAnswer(choice: number | null, ms: number): void;
}

function Trial({ trial, limitMs, progress, feedback, onAnswer }: TrialProps) {
  const elapsed = useStopwatch();
  const leftMs = useTimeLimit(limitMs, () => onAnswer(null, limitMs));
  useKeys((key) => {
    const choice = Number(key) - 1;
    if (choice in INKS) onAnswer(choice, elapsed());
  });

  return (
    <div className="mx-auto max-w-xl">
      <Hud progress={progress} leftMs={leftMs} limitMs={limitMs} />
      <p data-ink={trial.ink} className={cn("py-8 text-center sm:py-10 text-6xl font-semibold tracking-tight sm:text-7xl", inkText[trial.ink])}>
        {INKS[trial.word]}
      </p>
      <div role="group" aria-label="Ink colour" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {INKS.map((name, i) => (
          <button
            key={name}
            type="button"
            onPointerDown={() => onAnswer(i, elapsed())}
            // Keyboard and assistive technology arrive here without a pointer.
            onClick={(event) => event.detail === 0 && onAnswer(i, elapsed())}
            className="flex h-14 touch-manipulation items-center justify-center gap-2 rounded-tile border border-muted-foreground/50 bg-surface font-medium hover:border-primary"
          >
            {name}
            <kbd className="font-sans text-sm text-muted-foreground max-sm:hidden">{i + 1}</kbd>
          </button>
        ))}
      </div>
      <p aria-live="polite" className="mt-4 h-6 text-center text-muted-foreground">
        {feedback}
      </p>
    </div>
  );
}
