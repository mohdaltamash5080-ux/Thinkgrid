import type { GameId } from "@/config/games";
import type { AnyEngine } from "./registry";

/** For guests, whose rounds are dealt and scored in the browser. Loads one engine at a time. */
export const engineLoaders: Record<GameId, () => Promise<{ engine: unknown }>> = {
  "memory-matrix": () => import("./memory-matrix/round"),
  "pattern-iq": () => import("./pattern-iq/round"),
  stroop: () => import("./stroop/engine"),
  "mental-maths": () => import("./mental-maths/engine"),
  sudoku: () => import("./sudoku/engine"),
  "dual-n-back": () => import("./dual-n-back/engine"),
  "logic-detective": () => import("./logic-detective/engine"),
  "reaction-speed": () => import("./reaction-speed/engine"),
};

export const loadEngine = async (id: GameId) => (await engineLoaders[id]()).engine as AnyEngine;
