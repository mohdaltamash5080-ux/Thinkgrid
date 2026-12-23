import "server-only";

import { createHash } from "node:crypto";
import type { GameId } from "@/config/games";
import { checkAuthoredCase } from "@/games/logic-detective/authored";
import { logicCasesRequest } from "@/lib/ai/tasks";
import { askGemini, geminiEnabled, geminiModel } from "./gemini";
import { allow } from "./rate-limit";
import { createAdminClient } from "./supabase";

const GAME: GameId = "logic-detective";
/** Half the round. The other half comes from the built-in generator. */
export const PUZZLES_PER_ROUND = 2;
const BATCH = 6;

export const usesStoredPuzzles = (gameId: GameId) => gameId === GAME;

/** Asks Gemini for a few cases and keeps the ones that survive every check. */
export async function stockPuzzles(level: number): Promise<void> {
  if (!geminiEnabled()) return;
  try {
    // One batch at a time for each level, however many players start at once.
    if (!(await allow({ action: "stock-puzzles", max: 1, windowSeconds: 60 }, `${GAME}:${level}`))) return;
    const reply = await askGemini("puzzle writing", logicCasesRequest(level, BATCH));
    if (!reply) return;

    const rejected: string[] = [];
    const rows = reply.cases.flatMap((draft) => {
      const checked = checkAuthoredCase(draft, level);
      if (!checked.ok) {
        rejected.push(checked.reason);
        return [];
      }
      const { clues, intro, question } = checked.case;
      const fingerprint = createHash("sha256").update(JSON.stringify([intro, [...clues].sort(), question])).digest("hex");
      return [{ game_id: GAME, level, content: checked.case, fingerprint, model: geminiModel() }];
    });
    console.info(`Gemini cases for level ${level}: ${rows.length} kept, ${rejected.length} rejected`, rejected);
    if (rows.length === 0) return;
    const { error } = await createAdminClient().from("ai_puzzles").upsert(rows, { onConflict: "fingerprint", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  } catch (error) {
    // Runs after the player's reply was sent, so there is nobody to tell but the log.
    console.error("Stocking puzzles failed", error instanceof Error ? error.message : error);
  }
}
