import "server-only";

import type { GameId } from "@/config/games";
import { utcDayKey } from "@/games/pattern-iq/engine";
import { weekStart } from "@/lib/challenges";
import { getUserId } from "./session";
import { createUserClient } from "./supabase";

const SHOWN = 50;

export interface RankedPlayer {
  place: number;
  username: string;
  displayName: string;
  avatarKey: string;
  points: number;
  isYou: boolean;
}

interface Row {
  place: number;
  user_id: string;
  username: string;
  display_name: string;
  avatar_key: string;
  points: number;
}

async function toPlayers(rows: readonly Row[]): Promise<RankedPlayer[]> {
  const you = await getUserId();
  return rows.map((row) => ({
    place: row.place,
    username: row.username,
    displayName: row.display_name,
    avatarKey: row.avatar_key,
    points: row.points,
    isYou: row.user_id === you,
  }));
}

export async function getLeaderboard(game: GameId | null, period: "week" | "all"): Promise<RankedPlayer[]> {
  const { data, error } = await (await createUserClient()).rpc("get_leaderboard", {
    ...(game && { p_game: game }),
    ...(period === "week" && { p_since: `${weekStart(utcDayKey(new Date()))}T00:00:00Z` }),
    p_limit: SHOWN,
  });
  if (error) throw new Error(`Could not read the leaderboard: ${error.message}`);
  return toPlayers(data);
}

export async function getLadder(game: GameId | null): Promise<RankedPlayer[]> {
  const { data, error } = await (await createUserClient()).rpc("get_ladder", { ...(game && { p_game: game }), p_limit: SHOWN });
  if (error) throw new Error(`Could not read match ratings: ${error.message}`);
  return toPlayers(data);
}

export async function getChallengeBoard(challengeId: string): Promise<RankedPlayer[]> {
  const { data, error } = await (await createUserClient()).rpc("get_challenge_board", { p_challenge: challengeId, p_limit: SHOWN });
  if (error) throw new Error(`Could not read the challenge ranking: ${error.message}`);
  return toPlayers(data);
}
