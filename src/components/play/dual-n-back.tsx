"use client";

import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { LETTERS, type NBackMoves, type NBackRound } from "@/games/dual-n-back/engine";
import { cn } from "@/lib/utils";
import { useKeys } from "./hooks";
import { Hud } from "./hud";
import type { PlayProps } from "./types";

type Stream = "position" | "letter";

// Browsers load their voices a moment after they are first asked for.
function subscribeToVoices(onChange: () => void) {
  if (!("speechSynthesis" in window)) return () => {};
  speechSynthesis.addEventListener("voiceschanged", onChange);
  return () => speechSynthesis.removeEventListener("voiceschanged", onChange);
}
const hasVoice = () => "speechSynthesis" in window && speechSynthesis.getVoices().length > 0;

function speak(letter: string) {
  if (!hasVoice()) return;
  const words = new SpeechSynthesisUtterance(letter.toLowerCase());
  words.lang = "en-US";
  // A late letter would land on the wrong step.
  speechSynthesis.cancel();
  speechSynthesis.speak(words);
}

export default function DualNBackPlay({ puzzle, onFinish, onProgress }: PlayProps<NBackRound, NBackMoves>) {
  const { n, stepMs, positions, letters } = puzzle;
  const [step, setStep] = useState(0);
  const [lit, setLit] = useState(true);
  const [called, setCalled] = useState<Record<Stream, boolean>>({ position: false, letter: false });
  const moves = useRef<Record<Stream, boolean[]>>({ position: positions.map(() => false), letter: letters.map(() => false) });
  const voice = useSyncExternalStore(subscribeToVoices, hasVoice, () => false);
  const [choice, setChoice] = useState<boolean | null>(null);
  const showLetters = choice ?? !voice;

  const advance = useEffectEvent(() => {
    if (step + 1 === positions.length) return onFinish(moves.current);
    // Only finished steps, because a call can be taken back until its step ends.
    onProgress?.({ position: moves.current.position.slice(0, step + 1), letter: moves.current.letter.slice(0, step + 1) });
    setStep(step + 1);
    setLit(true);
    setCalled({ position: false, letter: false });
  });
  const say = useEffectEvent(() => speak(LETTERS[letters[step]!]!));

  useEffect(() => {
    say();
    // Going dark between steps shows a repeat in the same place as a new step.
    const off = setTimeout(() => setLit(false), stepMs * 0.45);
    const next = setTimeout(advance, stepMs);
    return () => {
      clearTimeout(off);
      clearTimeout(next);
    };
  }, [step, stepMs]);

  const call = (stream: Stream) => {
    if (step < n) return;
    const value = !called[stream];
    moves.current[stream][step] = value;
    setCalled({ ...called, [stream]: value });
  };
  useKeys((key) => {
    if (key.toLowerCase() === "a") call("position");
    if (key.toLowerCase() === "l") call("letter");
  });

  const letter = LETTERS[letters[step]!];
  return (
    <div className="mx-auto max-w-sm">
      <Hud progress={`Step ${step + 1} of ${positions.length}`} />
      <p className="mb-4 text-center text-lg font-medium">{step < n ? "Just watch and listen" : `Match with ${n} back?`}</p>
      <div aria-hidden className="board mx-auto grid w-full grid-cols-3 gap-2 [--around:25rem]" data-step={step}>
        {Array.from({ length: 9 }, (_, tile) => (
          <span key={tile} className={cn("aspect-square rounded-tile", lit && positions[step] === tile ? "bg-signal" : "bg-tile")} />
        ))}
      </div>
      <p className="mt-3 h-10 text-center text-3xl font-medium">{showLetters && lit ? letter : ""}</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {(["position", "letter"] as const).map((stream) => (
          <Button
            key={stream}
            variant="outline"
            aria-pressed={called[stream]}
            aria-disabled={step < n}
            onClick={() => call(stream)}
            className="h-16 touch-manipulation text-lg aria-disabled:opacity-50 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {stream === "position" ? "Position" : "Letter"}
            <kbd className="font-sans text-sm opacity-70 max-sm:hidden">{stream === "position" ? "A" : "L"}</kbd>
          </Button>
        ))}
      </div>
      <label className="mt-4 flex min-h-11 items-center justify-center gap-2 text-[0.9375rem] text-muted-foreground">
        <input type="checkbox" checked={showLetters} onChange={(event) => setChoice(event.target.checked)} className="size-4 accent-primary" />
        Show the letters
      </label>
      {!voice && <p className="mt-2 text-center text-sm text-muted-foreground">This browser has no voice to read them, so they&apos;re on screen.</p>}
    </div>
  );
}
