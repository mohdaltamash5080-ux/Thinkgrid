"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import type { GameId } from "@/config/games";
import type { PlayProps } from "./types";

type Screen = ComponentType<PlayProps<unknown, unknown>>;

const loading = () => (
  <div role="status" aria-label="Loading the game" className="mx-auto max-w-[27rem]">
    <Skeleton className="h-6 w-full" />
    <Skeleton className="mt-8 aspect-square w-full" />
  </div>
);

/** Each game is its own download, fetched when someone opens it. */
const screen = <P, M>(load: () => Promise<{ default: ComponentType<PlayProps<P, M>> }>) => dynamic(load, { loading }) as Screen;

export const screenLoaders: Record<GameId, () => Promise<unknown>> = {
  "memory-matrix": () => import("./memory-matrix"),
  "pattern-iq": () => import("./pattern-iq"),
  stroop: () => import("./stroop"),
  "mental-maths": () => import("./mental-maths"),
  sudoku: () => import("./sudoku"),
  "dual-n-back": () => import("./dual-n-back"),
  "logic-detective": () => import("./logic-detective"),
  "reaction-speed": () => import("./reaction-speed"),
};

export const gameScreens: Record<GameId, Screen> = {
  "memory-matrix": screen(() => import("./memory-matrix")),
  "pattern-iq": screen(() => import("./pattern-iq")),
  stroop: screen(() => import("./stroop")),
  "mental-maths": screen(() => import("./mental-maths")),
  sudoku: screen(() => import("./sudoku")),
  "dual-n-back": screen(() => import("./dual-n-back")),
  "logic-detective": screen(() => import("./logic-detective")),
  "reaction-speed": screen(() => import("./reaction-speed")),
};
