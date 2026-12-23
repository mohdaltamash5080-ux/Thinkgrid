"use client";

import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import type { GameId } from "@/config/games";
import type { ReviewItem } from "@/games/core/engine";
import type { LogicPuzzle } from "@/games/logic-detective/engine";
import type { PatternRoundPuzzle } from "@/games/pattern-iq/round";
import { renderPiece, Sequence } from "./pattern-iq";
import { RoundRequestError } from "./round-client";

type Explain = (question: number) => Promise<string>;

interface ReviewProps {
  gameId: GameId;
  puzzle: unknown;
  review: readonly ReviewItem[];
  /** Asks Gemini for another explanation. Left out when that isn't on offer. */
  explain?: Explain;
}

/** What the answers were and why, for the games that keep them back until the end. */
export function Review({ gameId, puzzle, review, explain }: ReviewProps) {
  return (
    <section aria-labelledby="review-title" className="mt-14 max-w-2xl">
      <h2 id="review-title" className="text-xl font-semibold">
        How each one worked
      </h2>
      <ol className="mt-2 divide-y">
        {review.map((item, i) => {
          const { title, body } = gameId === "pattern-iq" ? sequenceEntry(puzzle, item, i) : caseEntry(puzzle, item, i);
          const right = item.chosen === item.answer;
          return (
            <li key={i} className="py-7">
              <div className="mb-4 flex items-baseline justify-between gap-4">
                <h3 className="font-semibold">{title}</h3>
                <span className={right ? "text-primary-text" : "text-danger"}>{item.chosen === null ? "No answer" : right ? "Correct" : "Wrong"}</span>
              </div>
              {body}
              {item.note && (
                <div className="mt-4 border-l-2 border-danger pl-4">
                  <p className="leading-relaxed">{item.note}</p>
                  {explain && <SecondOpinion ask={() => explain(i)} />}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function sequenceEntry(puzzle: unknown, item: ReviewItem, i: number): { title: string; body: ReactNode } {
  const question = (puzzle as PatternRoundPuzzle).questions[i]!;
  return {
    title: `Sequence ${i + 1}`,
    body: (
      <>
        <Sequence question={question} filled={renderPiece(question.options[item.answer]!)} />
        <p className="mt-3 text-muted-foreground">{item.explanation.join(" ")}</p>
      </>
    ),
  };
}

function caseEntry(puzzle: unknown, item: ReviewItem, i: number): { title: string; body: ReactNode } {
  const { question, options } = (puzzle as LogicPuzzle).cases[i]!;
  return {
    title: question,
    body: (
      <>
        <p>It was {options[item.answer]}.</p>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 leading-relaxed text-muted-foreground">
          {item.explanation.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </>
    ),
  };
}

function SecondOpinion({ ask }: { ask: () => Promise<string> }) {
  const [state, setState] = useState<{ text?: string; error?: string; busy?: boolean }>({});
  const request = async () => {
    setState({ busy: true });
    try {
      setState({ text: await ask() });
    } catch (error) {
      setState({ error: error instanceof RoundRequestError ? error.message : "That didn't work. Try again in a moment." });
    }
  };
  if (state.text) {
    return (
      <div role="status" className="mt-4">
        <p className="leading-relaxed">{state.text}</p>
        <p className="mt-1.5 text-sm text-muted-foreground">Written by Gemini, so it may contain mistakes. The explanation above it is checked.</p>
      </div>
    );
  }
  return (
    <div className="mt-3">
      <Button variant="outline" disabled={state.busy} onClick={() => void request()}>
        {state.busy ? "Asking Gemini" : "Explain it another way"}
      </Button>
      {state.error && (
        <p role="status" className="mt-2 text-[0.9375rem] text-muted-foreground">
          {state.error}
        </p>
      )}
    </div>
  );
}
