"use client";

import { type FormEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { MATHS_LIMIT_MS, type MathsMoves, type MathsRound } from "@/games/mental-maths/engine";
import { useStopwatch, useTimeLimit } from "./hooks";
import { Hud } from "./hud";
import type { PlayProps } from "./types";

export default function MentalMathsPlay({ puzzle, onFinish, onProgress }: PlayProps<MathsRound, MathsMoves>) {
  const { questions } = puzzle;
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState("");
  const [feedback, setFeedback] = useState("");
  const answers = useRef<(number | null)[]>([]);
  const elapsed = useStopwatch();

  const finish = (ms: number) => {
    const rest = new Array<null>(questions.length - answers.current.length).fill(null);
    onFinish({ answers: [...answers.current, ...rest], ms });
  };
  const leftMs = useTimeLimit(MATHS_LIMIT_MS, () => finish(MATHS_LIMIT_MS));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (answers.current.length !== index) return;
    const { prompt, answer } = questions[index]!;
    const given = typed === "" ? null : Number(typed);
    answers.current.push(given);
    const solved = prompt.includes("?") ? prompt.replace("?", String(answer)) : `${prompt} = ${answer}`;
    setFeedback(given === answer ? `Correct: ${solved}` : `${given === null ? "Skipped" : "Not quite"}: ${solved}`);
    setTyped("");
    if (answers.current.length === questions.length) finish(Math.min(MATHS_LIMIT_MS, elapsed()));
    else {
      setIndex(answers.current.length);
      onProgress?.({ answers: [...answers.current] });
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <Hud progress={`Question ${index + 1} of ${questions.length}`} leftMs={leftMs} limitMs={MATHS_LIMIT_MS} />
      <form onSubmit={submit}>
        <label htmlFor="answer" className="block py-8 text-center text-4xl font-medium tracking-tight tabular-nums sm:text-5xl">
          {questions[index]!.prompt}
        </label>
        <div className="flex gap-2">
          <input
            id="answer"
            value={typed}
            onChange={(event) => setTyped(event.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="next"
            // The player has just pressed Start, so typing straight away is what they expect.
            autoFocus
            className="h-14 min-w-0 flex-1 rounded-control border border-muted-foreground/50 bg-surface text-center text-2xl tabular-nums"
          />
          <Button type="submit" className="h-14 w-24">
            {typed ? "Enter" : "Skip"}
          </Button>
        </div>
      </form>
      <p role="status" className="mt-5 h-6 text-center text-muted-foreground tabular-nums">
        {feedback}
      </p>
    </div>
  );
}
