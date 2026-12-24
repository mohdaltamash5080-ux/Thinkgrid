import "server-only";

import { randomInt } from "node:crypto";
import { after } from "next/server";
import { type Grade, InvalidMoves, scoreFor } from "@/games/core/engine";
import { extendsProgress, fillMoves, isLiveGame, type LiveGameId, partialMinimum, type Progress, readProgress, totalSteps } from "@/games/partial";
import { engines } from "@/games/registry";
import { CODE_LENGTH, CODE_LETTERS, type Lobby, type RoomReply, type RoomState } from "@/lib/live";
import type { RoundResult } from "@/lib/round-api";
import { supabaseConfig } from "@/lib/supabase/config";
import { allow } from "./rate-limit";
import { CLOCK_SLACK_MS } from "./round-timing";
import { dealRound, finishRound, RoundError } from "./rounds";
import { moveSchemas } from "./round-schemas";
import { createAdminClient } from "./supabase";

/** Long enough for every browser to hear about the match and load the game. */
const COUNTDOWN_SECONDS = 6;
/** On top of the longest a round can take, for loading and sending. */
const SPARE_SECONDS = 15;
/** Browsers may collect the puzzle this early, so that it appears on time. */
const EARLY_MS = 1200;

/** Unwraps a database reply. */
async function ask<R extends { data: unknown; error: { message: string } | null }>(what: string, reply: PromiseLike<R>): Promise<R["data"]> {
  const { data, error } = await reply;
  if (error) throw new Error(`Could not ${what}: ${error.message}`);
  return data;
}

const gone = () => new RoundError("room_missing", "There's no open room with that code. Check it, or ask for a new one.");

async function limit(userId: string, action: string, max: number, windowSeconds: number) {
  if (!(await allow({ action, max, windowSeconds }, userId))) {
    throw new RoundError("too_many", "That's a lot of requests in a short time. Wait a few minutes, then try again.");
  }
}

/**
 * Tells everyone in the room to look again. The message carries nothing, so it
 * needs no protection, and if it is lost the browsers still ask every few seconds.
 */
function nudge(room: RoomState | null) {
  const url = supabaseConfig()?.url;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!room || !url || !key) return;
  after(async () => {
    try {
      const reply = await fetch(`${url}/realtime/v1/api/broadcast`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: key },
        body: JSON.stringify({ messages: [{ topic: `room:${room.channel}`, event: "changed", payload: {}, private: false }] }),
        signal: AbortSignal.timeout(3000),
      });
      if (!reply.ok) console.error("Realtime refused a message", reply.status);
    } catch (error) {
      console.error("Realtime is unreachable", error instanceof Error ? error.message : error);
    }
  });
}

export async function getLobby(userId: string): Promise<Lobby> {
  return (await ask("read the lobby", createAdminClient().rpc("get_lobby", { p_user: userId }))) as Lobby;
}

export async function syncRoom(userId: string, code: string): Promise<RoomReply> {
  const room = await ask("read the room", createAdminClient().rpc("sync_room", { p_user: userId, p_code: code }));
  return { room, now: Date.now() };
}

async function changed(userId: string, code: string): Promise<RoomReply> {
  const reply = await syncRoom(userId, code);
  nudge(reply.room);
  return reply;
}

export async function createRoom(userId: string, room: { gameId: LiveGameId; level: number; isPublic: boolean; maxPlayers: number }): Promise<{ code: string }> {
  await limit(userId, "create-room", 20, 600);
  const db = createAdminClient();
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
    const made = await ask("create the room", db.rpc("create_room", {
      p_user: userId, p_code: code, p_game: room.gameId, p_level: room.level, p_public: room.isPublic, p_max: room.maxPlayers,
    }));
    if (made) return { code };
  }
  throw new Error("No free room code was found");
}

export async function joinRoom(userId: string, code: string): Promise<RoomReply> {
  // Also stops anyone from guessing their way into private rooms.
  await limit(userId, "join-room", 40, 600);
  const answer = await ask("join the room", createAdminClient().rpc("join_room", { p_user: userId, p_code: code }));
  if (answer === "missing") throw gone();
  if (answer === "full") throw new RoundError("room_full", "That room is full.");
  return changed(userId, code);
}

export async function leaveRoom(userId: string, code: string): Promise<RoomReply> {
  // Read first, because afterwards this player can no longer see it.
  const { room } = await syncRoom(userId, code);
  await ask("leave the room", createAdminClient().rpc("leave_room", { p_user: userId, p_code: code }));
  nudge(room);
  return { room: null, now: Date.now() };
}

export async function changeRoom(userId: string, code: string, gameId: LiveGameId, level: number): Promise<RoomReply> {
  await limit(userId, "change-room", 120, 600);
  await ask("change the room", createAdminClient().rpc("change_room", { p_user: userId, p_code: code, p_game: gameId, p_level: level }));
  return changed(userId, code);
}

export async function invite(userId: string, code: string, username: string): Promise<RoomReply> {
  await limit(userId, "invite", 20, 3600);
  await ask("send the invitation", createAdminClient().rpc("invite_player", { p_user: userId, p_code: code, p_username: username }));
  return syncRoom(userId, code);
}

export async function declineInvitation(userId: string, code: string): Promise<RoomReply> {
  await ask("decline the invitation", createAdminClient().rpc("decline_invitation", { p_user: userId, p_code: code }));
  return { room: null, now: Date.now() };
}

export async function startMatch(userId: string, code: string): Promise<RoomReply> {
  await limit(userId, "start-match", 40, 600);
  const { room } = await syncRoom(userId, code);
  if (!room) throw gone();
  const engine = engines[room.gameId];
  const answer = await ask("start the match", createAdminClient().rpc("start_match", {
    p_user: userId,
    p_code: code,
    p_game: room.gameId,
    p_level: room.level,
    p_seed: randomInt(2 ** 32),
    p_engine_version: engine.version,
    p_seconds: Math.ceil(engine.maxDurationMs(room.level) / 1000) + SPARE_SECONDS,
    p_delay: COUNTDOWN_SECONDS,
  }));
  if (answer === "not_host") throw new RoundError("not_host", "Only the host can start a match.");
  if (answer === "alone") throw new RoundError("not_enough", "Somebody else has to be here before you can start.");
  // "busy" means a match is already starting, which the new state shows.
  return changed(userId, code);
}

const over = () => new RoundError("closed", "This match is over.");

/** This player's part of a match, with the round rebuilt from its seed. */
async function openRound(userId: string, matchId: string) {
  const db = createAdminClient();
  const player = await ask("read the match", db.from("match_players").select("session_id, result, progress, progress_count")
    .eq("match_id", matchId).eq("user_id", userId).maybeSingle());
  if (!player?.session_id || player.result) throw over();
  const session = await ask("read the round", db.from("game_sessions").select("game_id, difficulty, seed, engine_version, status, started_at")
    .eq("id", player.session_id).eq("user_id", userId).maybeSingle());
  if (!session || session.status !== "active" || !isLiveGame(session.game_id)) throw over();
  const game = session.game_id;
  if (session.engine_version !== engines[game].version) throw over();
  const round = dealRound(game, session.seed, session.difficulty, null);
  return {
    game,
    round,
    level: session.difficulty,
    sessionId: player.session_id,
    total: totalSteps(game, round),
    locked: (player.progress ?? {}) as Progress,
    lockedCount: player.progress_count,
    startedAt: Date.parse(session.started_at),
  };
}

/** Hands over the puzzle, but not before the match begins. */
export async function matchPuzzle(userId: string, matchId: string): Promise<{ puzzle: unknown }> {
  const { game, round, startedAt } = await openRound(userId, matchId);
  if (Date.now() < startedAt - EARLY_MS) throw new RoundError("not_ready", "The match hasn't started yet.");
  return { puzzle: engines[game].present(round) };
}

type OpenRound = Awaited<ReturnType<typeof openRound>>;

/** Checks answers sent during or at the end of a match against those already locked in. */
function checkProgress(open: OpenRound, moves: unknown) {
  try {
    const { count, progress } = readProgress(open.game, moves, open.total);
    const filled = moveSchemas[open.game].safeParse(fillMoves(open.game, progress, open.total));
    if (!filled.success || count < open.lockedCount || !extendsProgress(open.locked, progress)) throw new InvalidMoves("Changed answers");
    return { count, progress, filled: filled.data };
  } catch (error) {
    if (error instanceof InvalidMoves) throw new RoundError("bad_request", "Those answers don't follow on from the ones already sent.");
    throw error;
  }
}

/** Locks in the answers so far and updates the score everyone sees. */
export async function reportProgress(userId: string, code: string, matchId: string, moves: unknown): Promise<RoomReply> {
  const open = await openRound(userId, matchId);
  const { count, progress, filled } = checkProgress(open, moves);
  const grade: Grade = engines[open.game].grade(open.round, filled);
  const elapsed = Date.now() - open.startedAt + CLOCK_SLACK_MS;
  if (partialMinimum(open.game, grade.minimumMs, count, open.total) > elapsed) {
    throw new RoundError("implausible", "Those answers came faster than they can be given.");
  }
  if (count > open.lockedCount) {
    await ask("save progress", createAdminClient().rpc("report_progress", {
      p_user: userId, p_match: matchId, p_from: open.lockedCount, p_count: count, p_progress: progress, p_score: scoreFor(open.level, grade.quality),
    }));
  }
  return changed(userId, code);
}

/**
 * Ends this player's round. Without moves, whatever was locked in counts, which
 * is how someone who reloaded the page mid-match keeps the answers they gave.
 */
export async function finishMatch(userId: string, code: string, matchId: string, moves?: unknown): Promise<RoundResult> {
  const open = await openRound(userId, matchId);
  let result: RoundResult;
  if (moves === undefined) {
    // Every one of these answers was checked against the clock when it arrived.
    result = await finishRound(userId, open.sessionId, fillMoves(open.game, open.locked, open.total), { trusted: true, overheadMs: 0 });
  } else {
    checkProgress(open, moves);
    // Everyone starts at a known moment, so there is less delay to allow for than in practice.
    result = await finishRound(userId, open.sessionId, moves, { overheadMs: 4000 });
  }
  await changed(userId, code);
  return result;
}
