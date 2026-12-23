import "server-only";

import { randomInt } from "node:crypto";
import { after } from "next/server";
import type { GameId } from "@/config/games";
import { type Grade, InvalidMoves, scoreFor, xpForScore } from "@/games/core/engine";
import { engines } from "@/games/registry";
import { earned } from "@/lib/achievements";
import type { RoundErrorCode, RoundResult, StartedRound } from "@/lib/round-api";
import { PUZZLES_PER_ROUND, stockPuzzles, usesStoredPuzzles } from "./ai-puzzles";
import { allow } from "./rate-limit";
import { moveSchemas } from "./round-schemas";
import { correctDuration, isPlausible } from "./round-timing";
import { createAdminClient } from "./supabase";

export class RoundError extends Error {
  constructor(
    readonly code: RoundErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const closed = () =>
  new RoundError("closed", "This round is no longer open. It may have run out of time, or you started another one.");

/** Rebuilds a round exactly as it was dealt, with any stored puzzles in place. */
export function dealRound(gameId: GameId, seed: number, level: number, content: unknown[] | null) {
  const engine = engines[gameId];
  const round = engine.deal(seed, level);
  return content?.length && engine.mix ? engine.mix(round, content) : round;
}

async function limitStarts(userId: string) {
  if (!(await allow({ action: "start-round", max: 60, windowSeconds: 600 }, userId))) {
    throw new RoundError("too_many", "That's a lot of rounds in a short time. Wait a few minutes, then carry on.");
  }
}

/** Five spare minutes for pauses between steps, and for sending again after a dropped connection. */
const secondsAllowed = (gameId: GameId, level: number) => Math.ceil(engines[gameId].maxDurationMs(level) / 1000) + 300;

export async function startRound(userId: string, gameId: GameId, level: number): Promise<StartedRound> {
  await limitStarts(userId);
  const engine = engines[gameId];
  const seed = randomInt(2 ** 32);
  const db = createAdminClient();
  let puzzles: string[] = [];
  if (usesStoredPuzzles(gameId)) {
    const picked = await db.rpc("pick_puzzles", { p_user: userId, p_game: gameId, p_level: level, p_limit: PUZZLES_PER_ROUND });
    // Without stored puzzles the round is dealt from the seed, as in every other game.
    if (picked.error) console.error("Stored puzzles were not read", picked.error.message);
    puzzles = picked.data ?? [];
    // Runs once the reply has gone out, so nobody waits for Gemini.
    if (puzzles.length < PUZZLES_PER_ROUND) after(() => stockPuzzles(level));
  }
  const { data, error } = await db.rpc("start_round", {
    p_user: userId,
    p_game: gameId,
    p_difficulty: level,
    p_seed: seed,
    p_engine_version: engine.version,
    p_seconds: secondsAllowed(gameId, level),
    p_puzzles: puzzles,
  });
  if (error) throw new Error(`Could not start a round: ${error.message}`);
  return { id: data.id, level, puzzle: engine.present(dealRound(gameId, seed, level, data.content)) };
}

export async function startChallengeRound(userId: string, challengeId: string): Promise<StartedRound> {
  await limitStarts(userId);
  const db = createAdminClient();
  const { data: challenge, error } = await db
    .from("challenges")
    .select("game_id, difficulty")
    .eq("id", challengeId)
    .maybeSingle();
  if (error) throw new Error(`Could not read the challenge: ${error.message}`);
  if (!challenge) throw new RoundError("bad_request", "That challenge doesn't exist.");

  const gameId = challenge.game_id as GameId;
  const engine = engines[gameId];
  const started = await db.rpc("start_challenge", {
    p_user: userId,
    p_challenge: challengeId,
    p_engine_version: engine.version,
    p_seconds: secondsAllowed(gameId, challenge.difficulty),
  });
  if (started.error) throw new Error(`Could not start the challenge: ${started.error.message}`);
  if (!started.data) {
    throw new RoundError("already_played", "You've already used your try, or this challenge has just ended.");
  }
  const { id, seed, level } = started.data;
  return { id, level, puzzle: engine.present(engine.deal(seed, level)) };
}

/**
 * Awards whatever the player has now earned. If this fails the round is still
 * saved, and the next round picks up anything that was missed.
 */
async function awardAchievements(userId: string): Promise<{ unlocked: string[]; xp: number } | null> {
  const db = createAdminClient();
  const facts = await db.rpc("get_player_facts", { p_user: userId });
  const awarded = facts.error ? facts : await db.rpc("award_achievements", { p_user: userId, p_ids: earned(facts.data) });
  if (awarded.error) {
    console.error("Achievements were not checked", awarded.error.message);
    return null;
  }
  return awarded.data as { unlocked: string[]; xp: number };
}

interface FinishOptions {
  /** How long loading and sending may take before the player's own clock is doubted. */
  overheadMs?: number;
  /** The moves were already checked against the clock, one at a time. */
  trusted?: boolean;
}

export async function finishRound(
  userId: string,
  roundId: string,
  rawMoves: unknown,
  { overheadMs, trusted = false }: FinishOptions = {},
): Promise<RoundResult> {
  const db = createAdminClient();
  const { data: round, error } = await db
    .from("game_sessions")
    .select("game_id, difficulty, seed, engine_version, status, started_at, content, mode")
    .eq("id", roundId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`Could not read the round: ${error.message}`);
  if (!round || round.status !== "active") throw closed();

  // A match has its own way in, which also holds players to the answers they locked in.
  if (round.mode === "match" && overheadMs === undefined) throw closed();

  const gameId = round.game_id as GameId;
  const engine = engines[gameId];
  // A new version of the game went live mid-round.
  if (round.engine_version !== engine.version) throw closed();

  const moves = moveSchemas[gameId].safeParse(rawMoves);
  if (!moves.success) throw new RoundError("bad_request", "Those moves don't fit this game.");

  const elapsedMs = Date.now() - Date.parse(round.started_at);
  let grade: Grade;
  try {
    const timed = correctDuration(moves.data, elapsedMs, engine.maxDurationMs(round.difficulty), overheadMs);
    grade = engine.grade(dealRound(gameId, round.seed, round.difficulty, round.content), timed);
  } catch (cause) {
    if (cause instanceof InvalidMoves) throw new RoundError("bad_request", "Those moves don't fit this round.");
    throw cause;
  }
  if (!trusted && !isPlausible(grade, elapsedMs)) {
    await db.rpc("reject_round", { p_user: userId, p_session: roundId });
    throw new RoundError("implausible", "This round finished faster than it can be played, so it wasn't saved.");
  }

  const score = scoreFor(round.difficulty, grade.quality);
  const xpGained = xpForScore(score);
  const durationMs = Math.max(1, Math.round(grade.durationMs));
  const saved = await db.rpc("finish_round", {
    p_user: userId,
    p_session: roundId,
    p_score: score,
    // Every game already scores on the shared 0 to 1000 scale.
    p_points: score,
    p_accuracy: Number(grade.accuracy.toFixed(4)),
    p_duration_ms: durationMs,
    p_reaction_ms: grade.medianReactionMs ?? null,
    p_xp: xpGained,
    p_input_log: moves.data,
  });
  if (saved.error) throw new Error(`Could not save the round: ${saved.error.message}`);
  if (!saved.data) throw closed();
  const { challengeXp, xp, streak, previousBest } = saved.data;
  const awarded = score > 0 ? await awardAchievements(userId) : null;

  return {
    score,
    accuracy: grade.accuracy,
    durationMs,
    medianReactionMs: grade.medianReactionMs,
    review: grade.review,
    saved: {
      xpGained: xpGained + challengeXp,
      xp: awarded?.xp ?? xp,
      streak,
      previousBest,
      unlocked: awarded?.unlocked ?? [],
    },
  };
}
