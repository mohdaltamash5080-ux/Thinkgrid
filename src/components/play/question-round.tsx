"use client";

import { type ReactNode, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { AnswerMoves } from "@/games/pattern-iq/round";
import { cn } from "@/lib/utils";
import { useStopwatch, useTimeLimit } from "./hooks";
import { Hud } from "./hud";

interface QuestionRoundProps {
  count: number;
  limitMs: number;
  noun: string;
  renderQuestion(index: number): ReactNode;
  /** The question itself, when what comes before it can be long. Stays on screen with the answers. */
  promptFor?(index: number): ReactNode;
  optionsFor(index: number): readonly ReactNode[];
  optionsClassName?: string;
  onFinish(moves: AnswerMoves): void;
  onProgress?(moves: Partial<AnswerMoves>): void;
}

/** One multiple-choice question at a time, against a shared clock. */
export function QuestionRound({ count, limitMs, noun, renderQuestion, promptFor, optionsFor, optionsClassName, onFinish, onProgress }: QuestionRoundProps) {
  const [index, setIndex] = useState(0);
  const answers = useRef<(number | null)[]>([]);
  const elapsed = useStopwatch();

  const finish = (ms: number) => {
    const rest = new Array<null>(count - answers.current.length).fill(null);
    onFinish({ answers: [...answers.current, ...rest], ms });
  };
  const leftMs = useTimeLimit(limitMs, () => finish(limitMs));

  const answer = (choice: number | null) => {
    if (answers.current.length !== index) return;
    answers.current.push(choice);
    if (answers.current.length === count) finish(Math.min(limitMs, elapsed()));
    else {
      setIndex(answers.current.length);
      onProgress?.({ answers: [...answers.current] });
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <Hud progress={`${noun} ${index + 1} of ${count}`} leftMs={leftMs} limitMs={limitMs} />
      <div key={index}>
        {renderQuestion(index)}
        <div className={cn("mt-6", promptFor && "sticky bottom-0 -mx-2 border-t bg-background px-2 pt-4 pb-2 sm:static sm:mx-0 sm:border-0 sm:p-0")}>
        {promptFor?.(index)}
        <div role="group" aria-label="Answers" className={cn("grid grid-cols-2 gap-2 sm:grid-cols-4", optionsClassName)}>
          {optionsFor(index).map((option, i) => (
            <button
              key={i}
              type="button"
              onClick={() => answer(i)}
              className="flex min-h-14 items-center justify-center rounded-tile border border-muted-foreground/50 bg-surface px-3 text-lg font-medium tabular-nums transition-colors hover:border-primary"
            >
              {option}
            </button>
          ))}
        </div>
        </div>
      </div>
      <Button variant="ghost" className="mt-4 -ml-5" onClick={() => answer(null)}>
        Skip
      </Button>
    </div>
  );
}
