import "server-only";

import { findGame, games } from "@/config/games";
import { utcDayKey } from "@/games/pattern-iq/engine";
import { achievements } from "@/lib/achievements";
import { activeStreak, levelFromXp } from "@/lib/progression";
import { getPersonalBests } from "./records";
import { requireUserId } from "./session";
import { createAdminClient, createUserClient } from "./supabase";

const PAGE = 15;

export async function getOwnProfile() {
  const userId = await requireUserId();
  const { data, error } = await (await createUserClient())
    .from("profiles")
    .select("username, display_name, avatar_key, is_public, created_at")
    .eq("id", userId)
    .single();
  if (error) throw new Error(`Could not read the profile: ${error.message}`);
  return {
    username: data.username,
    displayName: data.display_name,
    avatarKey: data.avatar_key,
    isPublic: data.is_public,
    joined: new Date(data.created_at),
  };
}

/** `before` is the time of the last round on the previous page, exactly as the database gave it. */
export async function getProfilePage(before: string | null) {
  const userId = await requireUserId();
  const supabase = await createUserClient();
  let history = supabase
    .from("game_scores")
    .select("session_id, game_id, score, accuracy, duration_ms, xp_awarded, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(PAGE + 1);
  if (before) history = history.lt("created_at", before);

  const [profile, bests, progress, unlocked, rounds, facts] = await Promise.all([
    getOwnProfile(),
    getPersonalBests(),
    supabase.from("player_progress").select("xp, current_streak, longest_streak, last_played_on").eq("user_id", userId).single(),
    supabase.from("user_achievements").select("achievement_id, unlocked_at").eq("user_id", userId),
    history,
    // Counted by the server for this verified player only.
    createAdminClient().rpc("get_player_facts", { p_user: userId }),
  ]);
  for (const { error } of [progress, unlocked, rounds, facts]) {
    if (error) throw new Error(`Profile query failed: ${error.message}`);
  }

  const dates = new Map(unlocked.data!.map((row) => [row.achievement_id, new Date(row.unlocked_at)]));
  const { xp, current_streak, longest_streak, last_played_on } = progress.data!;
  const page = rounds.data!.slice(0, PAGE);
  return {
    profile,
    facts: facts.data!,
    level: levelFromXp(xp),
    xp,
    streak: activeStreak(current_streak, last_played_on, utcDayKey(new Date())),
    longestStreak: longest_streak,
    bests: games.map(({ id, name }) => ({ id, name, best: bests?.[id] ?? null })),
    achievements: achievements.map(({ id, name, description, xp: reward, target, progress: count }) => ({
      id, name, description, xp: reward, target,
      progress: Math.min(target, count(facts.data!)),
      unlockedAt: dates.get(id) ?? null,
    })),
    rounds: page.map((row) => ({
      id: row.session_id,
      game: findGame(row.game_id)?.name ?? row.game_id,
      score: row.score,
      accuracy: row.accuracy,
      durationMs: row.duration_ms,
      xp: row.xp_awarded,
      playedAt: new Date(row.created_at),
    })),
    // The untouched timestamp: a Date would drop microseconds and could repeat a row.
    older: rounds.data!.length > PAGE ? page.at(-1)!.created_at : null,
  };
}
