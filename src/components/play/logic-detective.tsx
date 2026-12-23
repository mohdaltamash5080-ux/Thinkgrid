"use client";

import { LOGIC_LIMIT_MS, type LogicPuzzle } from "@/games/logic-detective/engine";
import type { AnswerMoves } from "@/games/pattern-iq/round";
import { QuestionRound } from "./question-round";
import type { PlayProps } from "./types";

const columns: Record<number, string> = { 3: "grid-cols-3 sm:grid-cols-3", 4: "sm:grid-cols-4", 5: "grid-cols-3 sm:grid-cols-5" };

export default function LogicDetectivePlay({ puzzle, onFinish, onProgress }: PlayProps<LogicPuzzle, AnswerMoves>) {
  const { cases } = puzzle;
  return (
    <QuestionRound
      count={cases.length}
      limitMs={LOGIC_LIMIT_MS}
      noun="Case"
      renderQuestion={(i) => {
        const { intro, clues, source } = cases[i]!;
        return (
          <>
            <p className="leading-relaxed text-muted-foreground">{intro}</p>
            <ul aria-label="Clues" className="mt-4 list-disc space-y-1 sm:mt-5 sm:space-y-1.5 pl-5 leading-relaxed marker:text-signal">
              {clues.map((clue) => (
                <li key={clue}>{clue}</li>
              ))}
            </ul>
            {source && <p className="mt-4 text-sm text-muted-foreground">Written by Gemini, solved and checked by ThinkGrid.</p>}
          </>
        );
      }}
      promptFor={(i) => <h2 className="mb-3 text-lg font-semibold sm:mb-6 sm:text-xl">{cases[i]!.question}</h2>}
      optionsFor={(i) => cases[i]!.options}
      // Every case in a round has the same number of people.
      optionsClassName={columns[cases[0]!.options.length]}
      onFinish={onFinish}
      onProgress={onProgress}
    />
  );
}
