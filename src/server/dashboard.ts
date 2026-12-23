import "server-only";

import { games } from "@/config/games";
import { utcDayKey } from "@/games/pattern-iq/engine";
import { recommend, summariseWeek } from "@/lib/dashboard-stats";
import { suggestLevel } from "@/lib/adaptive";
import { activeStreak, addDays, levelFromXp } from "@/lib/progression";
import { getCurrentChallenges } from "./challenges";
import { getRecentForm } from "./records";
import { requireUserId } from "./session";
import { createUserClient } from "./supabase";

const HISTORY_DAYS = 30;

export async function getDashboard(now = new Date()) {
  const userId = await requireUserId();
  const supabase = await createUserClient();
  const today = utcDayKey(now);

  // Row Level Security already limits these to the player. The explicit filters let Postgres use its indexes.
  const [form, challenges, profile, progress, history, recent] = await Promise.all([
    getRecentForm(),
    getCurrentChallenges(),
    supabase.from("profiles").select("display_name").eq("id", userId).single(),
    supabase.from("player_progress").select("xp, current_streak, longest_streak, last_played_on").eq("user_id", userId).single(),
    supabase
      .from("performance_history")
      .select("game_id, day, rounds, accuracy_sum, duration_ms_sum")
      .eq("user_id", userId)
      .gte("day", addDays(today, 1 - HISTORY_DAYS)),
    supabase
      .from("game_scores")
      .select("session_id, game_id, score, accuracy, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  for (const { error } of [profile, progress, history, recent]) {
    if (error) throw new Error(`Dashboard query failed: ${error.message}`);
  }

  const { xp, current_streak, longest_streak, last_played_on } = progress.data!;
  return {
    now,
    challenges,
    displayName: profile.data!.display_name,
    level: levelFromXp(xp),
    xp,
    streak: activeStreak(current_streak, last_played_on, today),
    longestStreak: longest_streak,
    week: summariseWeek(history.data!, today),
    recommendations: recommend(games, history.data!, today).map((item) => ({ ...item, next: suggestLevel(form[item.game.id] ?? []) })),
    recent: recent.data!.map((round) => ({
      id: round.session_id,
      game: games.find((game) => game.id === round.game_id)?.name ?? round.game_id,
      score: round.score,
      accuracy: round.accuracy,
      playedAt: new Date(round.created_at),
    })),
  };
}
