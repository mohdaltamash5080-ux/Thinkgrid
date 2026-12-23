"use client";

import { LOGIC_LIMIT_MS, type LogicPuzzle } from "@/games/logic-detective/engine";
import type { AnswerMoves } from "@/games/pattern-iq/round";
import { QuestionRound } from "./question-round";
import type { PlayProps } from "./types";

const columns: Record<number, string> = { 3: "sm:grid-cols-3", 4: "sm:grid-cols-4", 5: "sm:grid-cols-5" };

export default function LogicDetectivePlay({ puzzle, onFinish }: PlayProps<LogicPuzzle, AnswerMoves>) {
  const { cases } = puzzle;
  return (
    <QuestionRound
      count={cases.length}
      limitMs={LOGIC_LIMIT_MS}
      noun="Case"
      renderQuestion={(i) => {
        const { intro, clues, question, source } = cases[i]!;
        return (
          <>
            <p className="leading-relaxed text-muted-foreground">{intro}</p>
            <ul aria-label="Clues" className="mt-5 list-disc space-y-1.5 pl-5 leading-relaxed marker:text-signal">
              {clues.map((clue) => (
                <li key={clue}>{clue}</li>
              ))}
            </ul>
            {source && <p className="mt-4 text-sm text-muted-foreground">Written by Gemini, solved and checked by ThinkGrid.</p>}
            <h2 className="mt-7 text-xl font-semibold">{question}</h2>
          </>
        );
      }}
      optionsFor={(i) => cases[i]!.options}
      // Every case in a round has the same number of people.
      optionsClassName={columns[cases[0]!.options.length]}
      onFinish={onFinish}
    />
  );
}
