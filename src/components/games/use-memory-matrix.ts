"use client";

import { useCallback, useEffect, useReducer } from "react";
import { initialState, matrixReducer } from "@/games/memory-matrix/engine";

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;

/** Connects the pure engine to the clock and to a random seed. */
export function useMemoryMatrix() {
  const [state, dispatch] = useReducer(matrixReducer, initialState);
  const { phase, targets, config } = state;

  // `targets` is a fresh array for each deal, so every new round gets its own timer.
  useEffect(() => {
    if (phase !== "showing") return;
    const timer = setTimeout(() => dispatch({ type: "hide" }), config.revealMs);
    return () => clearTimeout(timer);
  }, [phase, targets, config.revealMs]);

  const start = useCallback(() => dispatch({ type: "start", seed: newSeed() }), []);
  const advance = useCallback(() => dispatch({ type: "advance", seed: newSeed() }), []);
  const press = useCallback((tile: number) => dispatch({ type: "press", tile }), []);

  return { state, start, advance, press };
}

export type MemoryMatrixGame = ReturnType<typeof useMemoryMatrix>;
