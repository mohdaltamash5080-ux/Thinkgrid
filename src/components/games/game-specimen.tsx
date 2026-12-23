import type { ReactNode } from "react";
import { Glyph } from "@/components/games/glyph";
import type { GameId } from "@/config/games";
import { cn } from "@/lib/utils";

/** A fragment of each game's own material, used in place of an icon. */

function Tiles({ size, signal = [], primary = [], className }: { size: number; signal?: number[]; primary?: number[]; className?: string }) {
  return (
    <div className={cn("grid gap-1", className)} style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }}>
      {Array.from({ length: size * size }, (_, i) => (
        <span
          key={i}
          className={cn("aspect-square rounded-[3px] bg-tile", signal.includes(i) && "bg-signal", primary.includes(i) && "bg-primary")}
        />
      ))}
    </div>
  );
}

const sudokuBox = [5, 3, null, 6, null, null, null, 9, 8];

const specimens: Record<GameId, ReactNode> = {
  "memory-matrix": (
    <div className="flex w-full items-center gap-5">
      <Tiles size={4} signal={[1, 6, 8, 11, 13]} className="min-w-0 max-w-24 flex-1" />
      <Tiles size={4} className="min-w-0 max-w-24 flex-1" />
      <Tiles size={4} primary={[1, 6, 8]} className="min-w-0 max-w-24 flex-1" />
    </div>
  ),
  "pattern-iq": (
    <div className="flex items-center gap-4">
      <Glyph glyph={{ shape: "circle", colour: "violet" }} className="size-9" />
      <Glyph glyph={{ shape: "triangle", colour: "cyan" }} className="size-9" />
      <Glyph glyph={{ shape: "square", colour: "violet" }} className="size-9" />
      <Glyph glyph={{ shape: "circle", colour: "cyan" }} className="size-9" />
      <span className="flex size-10 items-center justify-center rounded-tile border-2 border-dashed border-muted-foreground text-muted-foreground">?</span>
    </div>
  ),
  stroop: (
    <p className="flex gap-4 text-2xl font-semibold tracking-tight">
      <span className="text-signal">violet</span>
      <span className="text-primary">amber</span>
      <span className="text-amber">cyan</span>
    </p>
  ),
  "mental-maths": <p className="text-3xl font-medium tracking-tight tabular-nums">17 × 6 − 14</p>,
  sudoku: (
    <div className="grid w-24 grid-cols-3 border-t border-l border-muted-foreground/60">
      {sudokuBox.map((n, i) => (
        <span key={i} className="flex aspect-square items-center justify-center border-r border-b border-muted-foreground/60 font-medium tabular-nums">
          {n}
        </span>
      ))}
    </div>
  ),
  "dual-n-back": (
    <div className="flex items-center gap-5">
      <Tiles size={3} signal={[5]} className="w-20" />
      <span className="text-4xl font-medium">K</span>
    </div>
  ),
  "logic-detective": (
    <div className="space-y-1.5 text-lg">
      <p className="text-muted-foreground line-through">Asha</p>
      <p className="text-muted-foreground line-through">Marcus</p>
      <p className="font-medium">Priya</p>
    </div>
  ),
  "reaction-speed": (
    <div className="flex items-center gap-4">
      <span className="size-14 rounded-full border-2 border-muted-foreground/60" />
      <span className="size-14 rounded-full bg-signal" />
    </div>
  ),
};

export function GameSpecimen({ id, className }: { id: GameId; className?: string }) {
  return (
    <div aria-hidden className={cn("flex h-28 items-center", className)}>
      {specimens[id]}
    </div>
  );
}
