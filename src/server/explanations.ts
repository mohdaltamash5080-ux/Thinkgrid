import "server-only";

import type { GameId } from "@/config/games";
import type { ReviewItem } from "@/games/core/engine";
import type { LogicRound } from "@/games/logic-detective/engine";
import type { PatternRound } from "@/games/pattern-iq/round";
import { engines } from "@/games/registry";
import { problemWith } from "@/lib/ai/checks";
import { explainRequest } from "@/lib/ai/tasks";
import { askGemini } from "./gemini";
import { allow } from "./rate-limit";
import { dealRound, RoundError } from "./rounds";
import { createAdminClient } from "./supabase";

const piece = (value: unknown) => (typeof value === "number" ? String(value) : Object.values(value as object).reverse().join(" "));

/** The puzzle in words, with the checked reasoning. This is all Gemini gets to work from. */
function describe(gameId: GameId, round: unknown, index: number, item: ReviewItem): { facts: string; mustMention: string } | null {
  if (item.chosen === null) return null;
  if (gameId === "pattern-iq") {
    const puzzle = (round as PatternRound).puzzles[index]!;
    const shown = puzzle.sequence.map((value, i) => (i === puzzle.missingIndex ? "[gap]" : piece(value))).join(", ");
    const [chosen, answer] = [piece(puzzle.options[item.chosen]), piece(puzzle.options[item.answer])];
    return {
      facts: `Puzzle: find what fills the gap in this sequence: ${shown}.\nRule: ${item.explanation.join(" ")}\nCorrect answer: ${answer}\nThe player chose: ${chosen}\nWhat goes wrong: ${item.note}`,
      mustMention: answer,
    };
  }
  if (gameId === "logic-detective") {
    const { intro, clues, question, options } = (round as LogicRound).cases[index]!;
    return {
      facts: `Puzzle: ${intro}\nClues: ${clues.join(" ")}\nQuestion: ${question}\nCorrect answer: ${options[item.answer]}\nThe player chose: ${options[item.chosen]}\nReasoning they have seen: ${item.explanation.join(" ")}\nWhat rules out their choice: ${item.note}`,
      mustMention: options[item.answer]!,
    };
  }
  return null;
}

/** A second explanation of one wrong answer, written by Gemini and kept with the round. */
export async function explainMistake(userId: string, roundId: string, index: number): Promise<{ text: string }> {
  const db = createAdminClient();
  const [session, score, note] = await Promise.all([
    db.from("game_sessions").select("game_id, difficulty, seed, content, engine_version").eq("id", roundId).eq("user_id", userId).eq("status", "completed").maybeSingle(),
    db.from("game_scores").select("input_log").eq("session_id", roundId).eq("user_id", userId).maybeSingle(),
    db.from("round_notes").select("body").eq("session_id", roundId).eq("question", index).maybeSingle(),
  ]);
  for (const { error } of [session, score, note]) if (error) throw new Error(`Could not read the round: ${error.message}`);
  if (!session.data || !score.data) throw new RoundError("bad_request", "That round doesn't exist.");
  if (note.data) return { text: note.data.body };

  const { game_id, seed, difficulty, content, engine_version } = session.data;
  const gameId = game_id as GameId;
  const engine = engines[gameId];
  const none = new RoundError("no_explanation", "There's no second explanation right now. The one above has been checked by the game.");
  if (engine_version !== engine.version) throw none;

  const round = dealRound(gameId, seed, difficulty, content);
  const item = engine.grade(round, score.data.input_log).review?.[index];
  const puzzle = item?.note ? describe(gameId, round, index, item) : null;
  if (!puzzle) throw new RoundError("bad_request", "There's nothing to explain there.");
  if (!(await allow({ action: "explain", max: 20, windowSeconds: 86_400 }, userId))) {
    throw new RoundError("too_many", "That's the last extra explanation for today. More tomorrow.");
  }

  const reply = await askGemini("explanation", explainRequest(puzzle.facts));
  if (!reply) throw none;
  const text = reply.explanation.trim();
  const problem = problemWith(text, puzzle.facts, 800) ?? (text.toLowerCase().includes(puzzle.mustMention.toLowerCase()) ? null : "the right answer is missing");
  if (problem) {
    console.warn(`Gemini explanation dropped: ${problem}`);
    throw none;
  }
  const saved = await db.from("round_notes").upsert({ session_id: roundId, question: index, body: text }, { onConflict: "session_id,question", ignoreDuplicates: true });
  if (saved.error) console.error("Explanation was not kept", saved.error.message);
  return { text };
}
