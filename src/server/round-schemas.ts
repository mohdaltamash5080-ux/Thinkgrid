import "server-only";

import { z } from "zod";
import type { GameId } from "@/config/games";
import { MAX_DIFFICULTY } from "@/games/core/engine";

const ms = z.number().min(0).max(3_600_000);
const answers = z.array(z.number().int().min(-1_000_000).max(1_000_000).nullable()).max(40);
const flags = z.array(z.boolean()).max(40);
const cell = z.number().int().min(0).max(80);

/** Shape and size limits. Whether moves fit the round itself is for the engine to check. */
export const moveSchemas: Record<GameId, z.ZodType> = {
  "memory-matrix": z.object({
    boards: z.array(z.object({ presses: z.array(z.number().int().min(0).max(48)).max(49), ms })).max(10),
  }),
  "pattern-iq": z.object({ answers, ms }),
  stroop: z.object({ answers, times: z.array(ms).max(40) }),
  "mental-maths": z.object({ answers, ms }),
  sudoku: z.object({ grid: z.array(z.number().int().min(0).max(9)).length(81), hints: z.array(cell).max(81), ms }),
  "dual-n-back": z.object({ position: flags, letter: flags }),
  "logic-detective": z.object({ answers, ms }),
  "reaction-speed": z.object({ responses: z.array(z.number().min(-20_000).max(20_000).nullable()).max(40) }),
};

const practiceSchema = z.object({
  gameId: z.enum(Object.keys(moveSchemas) as [GameId, ...GameId[]]),
  level: z.number().int().min(1).max(MAX_DIFFICULTY),
});
/** A practice round names a game and level. A challenge has both already. */
export const startSchema = z.union([practiceSchema, z.object({ challengeId: z.uuid() })]);
export const finishSchema = z.object({ moves: z.unknown() });
export const explainSchema = z.object({ question: z.number().int().min(0).max(40) });
export const roundIdSchema = z.uuid();
