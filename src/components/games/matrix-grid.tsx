"use client";

import { X } from "lucide-react";
import * as m from "motion/react-m";
import { type KeyboardEvent, type RefObject, useRef } from "react";
import type { MatrixState } from "@/games/memory-matrix/engine";
import { cn } from "@/lib/utils";

export type TileLook = "off" | "signal" | "found" | "missed" | "overlooked";

const tileStyles: Record<TileLook, string> = {
  off: "bg-tile",
  signal: "bg-signal",
  found: "bg-primary",
  missed: "border-2 border-danger bg-transparent text-danger",
  overlooked: "border-2 border-signal bg-transparent",
};

export function tileLook(state: MatrixState, tile: number): TileLook {
  if (state.phase === "showing") return state.targets.includes(tile) ? "signal" : "off";
  if (state.found.includes(tile)) return "found";
  if (state.missed.includes(tile)) return "missed";
  if (state.phase === "failed" && state.targets.includes(tile)) return "overlooked";
  return "off";
}

export const placeOf = (tile: number, size: number) => `row ${Math.floor(tile / size) + 1}, column ${(tile % size) + 1}`;

interface MatrixGridProps {
  size: number;
  look(tile: number): TileLook;
  phase: string;
  canPress: boolean;
  onPress(tile: number): void;
  gridRef?: RefObject<HTMLDivElement | null>;
}

export function MatrixGrid({ size, look, phase, canPress, onPress, gridRef }: MatrixGridProps) {
  const own = useRef<HTMLDivElement>(null);
  const grid = gridRef ?? own;

  const onArrow = (event: KeyboardEvent, tile: number) => {
    const column = tile % size;
    const next =
      event.key === "ArrowRight" && column < size - 1 ? tile + 1
      : event.key === "ArrowLeft" && column > 0 ? tile - 1
      : event.key === "ArrowDown" && tile + size < size * size ? tile + size
      : event.key === "ArrowUp" && tile >= size ? tile - size
      : null;
    if (next === null) return;
    event.preventDefault();
    grid.current?.querySelector<HTMLElement>(`[data-tile="${next}"]`)?.focus();
  };

  return (
    <div
      ref={grid}
      role="group"
      aria-label="Board"
      data-phase={phase}
      className="grid aspect-square"
      style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`, gap: size > 5 ? 6 : 8 }}
    >
      {Array.from({ length: size * size }, (_, tile) => {
        const state = look(tile);
        return (
          <m.button
            key={`${size}-${tile}`}
            type="button"
            data-tile={tile}
            data-look={state}
            aria-label={`${placeOf(tile, size)}${state === "found" ? ", correct" : state === "missed" ? ", wrong" : ""}`}
            aria-disabled={!canPress}
            tabIndex={canPress ? 0 : -1}
            onClick={() => canPress && onPress(tile)}
            onKeyDown={(event) => onArrow(event, tile)}
            animate={{ scale: state === "found" ? [0.86, 1] : 1, x: state === "missed" ? [0, -4, 4, -2, 0] : 0 }}
            transition={{ duration: 0.2 }}
            className={cn(
              "flex aspect-square items-center justify-center rounded-tile transition-colors duration-150",
              tileStyles[state],
              canPress ? state === "off" && "hover:bg-tile-hover" : "cursor-default",
            )}
          >
            {state === "missed" && <X className="size-1/2" aria-hidden />}
          </m.button>
        );
      })}
    </div>
  );
}
