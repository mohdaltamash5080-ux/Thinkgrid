import type { GameId } from "@/config/games";
import type { Engine } from "./core/engine";
import { engine as dualNBack } from "./dual-n-back/engine";
import { engine as logicDetective } from "./logic-detective/engine";
import { engine as memoryMatrix } from "./memory-matrix/round";
import { engine as mentalMaths } from "./mental-maths/engine";
import { engine as patternIq } from "./pattern-iq/round";
import { engine as reactionSpeed } from "./reaction-speed/engine";
import { engine as stroop } from "./stroop/engine";
import { engine as sudoku } from "./sudoku/engine";

export type AnyEngine = Engine<unknown, unknown, unknown>;

/** Every engine at once, for the server. The browser loads only the game being played. */
export const engines: Record<GameId, AnyEngine> = {
  "memory-matrix": memoryMatrix as AnyEngine,
  "pattern-iq": patternIq as AnyEngine,
  stroop: stroop as AnyEngine,
  "mental-maths": mentalMaths as AnyEngine,
  sudoku: sudoku as AnyEngine,
  "dual-n-back": dualNBack as AnyEngine,
  "logic-detective": logicDetective as AnyEngine,
  "reaction-speed": reactionSpeed as AnyEngine,
};
