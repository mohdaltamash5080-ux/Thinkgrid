"use client";

import type { ReactNode } from "react";
import { Glyph } from "@/components/games/glyph";
import type { Glyph as GlyphData } from "@/games/pattern-iq/engine";
import { type AnswerMoves, PATTERN_LIMIT_MS, type PatternQuestion, type PatternRoundPuzzle } from "@/games/pattern-iq/round";
import { cn } from "@/lib/utils";
import { QuestionRound } from "./question-round";
import type { PlayProps } from "./types";

export const renderPiece = (piece: number | GlyphData): ReactNode => (typeof piece === "number" ? piece : <Glyph glyph={piece} />);

/** `filled` shows what belongs in the gap, for the review afterwards. */
export function Sequence({ question, filled }: { question: PatternQuestion; filled?: ReactNode }) {
  return (
    <ol aria-label="Sequence" className="grid grid-cols-6 gap-1.5 sm:gap-2">
      {question.sequence.map((piece, i) => (
        <li
          key={i}
          className={cn(
            "flex h-14 items-center justify-center rounded-tile font-medium tabular-nums sm:h-16 sm:text-xl",
            piece !== null ? "bg-tile" : filled ? "border-2 border-primary" : "border-2 border-dashed border-muted-foreground text-muted-foreground",
          )}
        >
          {piece !== null ? renderPiece(piece) : (filled ?? <span aria-label="missing">?</span>)}
        </li>
      ))}
    </ol>
  );
}

export default function PatternIqPlay({ puzzle, onFinish, onProgress }: PlayProps<PatternRoundPuzzle, AnswerMoves>) {
  const { questions } = puzzle;
  return (
    <QuestionRound
      count={questions.length}
      limitMs={PATTERN_LIMIT_MS}
      noun="Sequence"
      renderQuestion={(i) => <Sequence question={questions[i]!} />}
      optionsFor={(i) => questions[i]!.options.map(renderPiece)}
      optionsClassName="grid-cols-4"
      onFinish={onFinish}
      onProgress={onProgress}
    />
  );
}
