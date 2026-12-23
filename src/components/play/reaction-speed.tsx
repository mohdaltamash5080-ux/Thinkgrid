"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { judge, type Outcome, type ReactionMoves, type ReactionRound, RESPONSE_WINDOW_MS } from "@/games/reaction-speed/engine";
import { cn } from "@/lib/utils";
import { useKeys } from "./hooks";
import { Hud } from "./hud";
import type { PlayProps } from "./types";

type Phase = "waiting" | "signal" | "between";

const words: Record<Exclude<Outcome, "good">, string> = {
  early: "Too early. That one's void.",
  missed: "Missed it",
  decoyed: "That was a decoy",
  held: "Well held. That was a decoy.",
};

export default function ReactionSpeedPlay({ puzzle, onFinish, onProgress }: PlayProps<ReactionRound, ReactionMoves>) {
  const { trials } = puzzle;
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("waiting");
  const [message, setMessage] = useState("Wait for it");
  const responses = useRef<(number | null)[]>([]);
  // When the signal appeared, or when it is due.
  const signalAt = useRef(0);
  const trial = trials[index]!;

  const record = (response: number | null) => {
    if (responses.current.length !== index) return;
    responses.current.push(response);
    const outcome = judge(trial, response);
    setMessage(outcome === "good" ? `${Math.round(response!)} ms` : words[outcome]);
    setPhase("between");
  };
  const miss = useEffectEvent(() => record(null));
  const next = useEffectEvent(() => {
    if (responses.current.length === trials.length) return onFinish({ responses: responses.current });
    onProgress?.({ responses: [...responses.current] });
    setIndex(responses.current.length);
    setMessage("Wait for it");
    setPhase("waiting");
  });

  useEffect(() => {
    if (phase === "waiting") {
      signalAt.current = performance.now() + trial.delayMs;
      const timer = setTimeout(() => setPhase("signal"), trial.delayMs);
      return () => clearTimeout(timer);
    }
    if (phase === "signal") {
      // Time from the frame that paints the signal, not from when we asked for it.
      const frame = requestAnimationFrame((now) => (signalAt.current = now));
      const timer = setTimeout(miss, RESPONSE_WINDOW_MS + 20);
      return () => {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
      };
    }
    const timer = setTimeout(next, 900);
    return () => clearTimeout(timer);
  }, [phase, trial]);

  // The event's own timestamp leaves out any delay before this code ran.
  const press = (at: number) => {
    if (phase !== "between") record(at - signalAt.current);
  };
  useKeys((key, event) => {
    if (key !== " ") return;
    event.preventDefault();
    press(event.timeStamp);
  });

  return (
    <div className="board mx-auto max-w-sm [--around:14rem]">
      <Hud progress={`Try ${index + 1} of ${trials.length}`} />
      <button
        type="button"
        data-phase={phase}
        data-decoy={trial.decoy}
        aria-label="Press when the signal appears"
        onPointerDown={(event) => press(event.timeStamp)}
        className="grid w-full touch-manipulation grid-cols-3 gap-2 rounded-xl border p-3 select-none"
      >
        {Array.from({ length: 9 }, (_, tile) => {
          const on = phase === "signal" && trial.tile === tile;
          return (
            <span
              key={tile}
              className={cn("aspect-square rounded-tile", !on && "bg-tile", on && !trial.decoy && "bg-signal", on && trial.decoy && "decoy")}
            />
          );
        })}
      </button>
      <p role="status" className="mt-6 h-9 text-center text-2xl font-medium tabular-nums">
        {message}
      </p>
    </div>
  );
}
