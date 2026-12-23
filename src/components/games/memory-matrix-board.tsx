"use client";

import * as m from "motion/react-m";
import { type MouseEvent, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  generatePattern,
  levelConfig,
  MAX_LEVEL,
  MAX_MISTAKES,
  type MatrixState,
} from "@/games/memory-matrix/engine";
import { MatrixGrid, placeOf, tileLook } from "./matrix-grid";
import type { MemoryMatrixGame } from "./use-memory-matrix";

// Before the first round the board shows a real level 12 deal.
const previewConfig = levelConfig(MAX_LEVEL);
const previewTargets = generatePattern(12, previewConfig);

function statusText({ phase, level, targets, found, missed, score }: MatrixState): { title: string; detail: string } {
  const left = targets.length - found.length;
  const mistakesLeft = MAX_MISTAKES - missed.length;
  switch (phase) {
    case "idle":
      return { title: "This is level 12", detail: "You start with three tiles on a 3 by 3 board." };
    case "showing":
      return { title: "Memorise the pattern", detail: `${targets.length} tiles are lit.` };
    case "recall":
      return {
        title: `${left} ${left === 1 ? "tile" : "tiles"} to find`,
        detail: `${mistakesLeft} ${mistakesLeft === 1 ? "mistake" : "mistakes"} left before the round ends.`,
      };
    case "cleared":
      return { title: `Level ${level} cleared`, detail: `Score ${score}` };
    case "failed":
      return { title: `Round over on level ${level}`, detail: `Score ${score}. Outlined tiles are the ones you had left.` };
  }
}

export function MemoryMatrixBoard({ game }: { game: MemoryMatrixGame }) {
  const { state, start, advance, press } = game;
  const { phase, targets } = state;
  const grid = useRef<HTMLDivElement>(null);
  const viaKeyboard = useRef(false);

  const { size } = phase === "idle" ? previewConfig : state.config;
  const status = statusText(state);
  // Someone who started the round from the keyboard lands on the board when it is their turn.
  useEffect(() => {
    if (phase === "recall" && viaKeyboard.current) {
      viaKeyboard.current = false;
      grid.current?.querySelector<HTMLElement>('[data-tile="0"]')?.focus();
    }
  }, [phase]);

  const onAction = (action: () => void) => (event: MouseEvent) => {
    viaKeyboard.current = event.detail === 0;
    action();
  };

  return (
    <section id="play" aria-label="Memory Matrix" className="w-full max-w-[27rem] scroll-mt-24">
      <MatrixGrid
        gridRef={grid}
        size={size}
        phase={phase}
        canPress={phase === "recall"}
        onPress={press}
        look={(tile) => (phase === "idle" ? (previewTargets.includes(tile) ? "signal" : "off") : tileLook(state, tile))}
      />

      <div className="mt-3 h-1 overflow-hidden rounded-full bg-tile" aria-hidden>
        {phase === "showing" && (
          <m.div
            key={targets.join()}
            className="h-full origin-left bg-signal"
            initial={{ scaleX: 1 }}
            animate={{ scaleX: 0 }}
            transition={{ duration: state.config.revealMs / 1000, ease: "linear" }}
          />
        )}
      </div>

      <div className="mt-4 flex min-h-16 items-center justify-between gap-4">
        <div role="status">
          <p className="font-medium">{status.title}</p>
          <p className="text-[0.9375rem] text-muted-foreground">{status.detail}</p>
          {phase === "showing" && <p className="sr-only">Lit tiles: {targets.map((tile) => placeOf(tile, size)).join("; ")}.</p>}
        </div>
        {phase === "idle" && <Button onClick={onAction(start)}>Start level 1</Button>}
        {phase === "cleared" && (
          <Button onClick={onAction(advance)}>{state.level < MAX_LEVEL ? `Start level ${state.level + 1}` : "Play level 12 again"}</Button>
        )}
        {phase === "failed" && <Button onClick={onAction(start)}>Try again</Button>}
        {phase === "recall" && (
          <Button variant="outline" onClick={onAction(start)}>
            Restart
          </Button>
        )}
      </div>
    </section>
  );
}
