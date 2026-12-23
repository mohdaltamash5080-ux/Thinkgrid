import type { GameId } from "@/config/games";
import type { Lobby, MatchResult, RoomState } from "../live";
import type { PlayerFacts } from "../achievements";
import type { PerformanceRow } from "../performance";
import type { RecentForm } from "../summary";

/**
 * The tables this app reads, matching supabase/migrations.
 * Once a project is linked, replace this file with the generated version:
 *   npx supabase gen types typescript --linked --schema public > src/lib/supabase/database.types.ts
 */
type ReadOnly<Row> = { Row: Row; Insert: never; Update: never; Relationships: [] };

/** Written by the server only. */
type Stored<Row> = { Row: Row; Insert: Partial<Row>; Update: never; Relationships: [] };

type RankingRow = {
  place: number;
  user_id: string;
  username: string;
  display_name: string;
  avatar_key: string;
  points: number;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          username: string;
          display_name: string;
          avatar_key: string;
          is_public: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: { username?: string; display_name?: string; avatar_key?: string; is_public?: boolean };
        Relationships: [];
      };
      user_achievements: ReadOnly<{ user_id: string; achievement_id: string; unlocked_at: string }>;
      player_progress: ReadOnly<{
        user_id: string;
        xp: number;
        current_streak: number;
        longest_streak: number;
        last_played_on: string | null;
        updated_at: string;
      }>;
      game_sessions: ReadOnly<{
        id: string;
        user_id: string;
        game_id: string;
        mode: "practice" | "challenge" | "match";
        status: "active" | "completed" | "expired" | "rejected";
        difficulty: number;
        seed: number;
        engine_version: number;
        content: unknown[] | null;
        started_at: string;
        expires_at: string;
        completed_at: string | null;
      }>;
      challenges: ReadOnly<{
        id: string;
        cadence: "daily" | "weekly";
        starts_on: string;
        game_id: string;
        difficulty: number;
        seed: number;
        xp_reward: number;
      }>;
      game_scores: ReadOnly<{
        session_id: string;
        user_id: string;
        game_id: string;
        score: number;
        rating_points: number;
        accuracy: number;
        duration_ms: number;
        median_reaction_ms: number | null;
        xp_awarded: number;
        input_log: unknown;
        created_at: string;
      }>;
      match_players: ReadOnly<{
        match_id: string;
        user_id: string;
        session_id: string | null;
        live_score: number;
        progress: unknown;
        progress_count: number;
        result: MatchResult | null;
        rating_before: number | null;
        rating_after: number | null;
      }>;
      ai_puzzles: Stored<{ id: string; game_id: string; level: number; content: unknown; fingerprint: string; model: string }>;
      round_notes: Stored<{ session_id: string; question: number; body: string }>;
      ai_summaries: Stored<{ user_id: string; day: string; range: string; content: unknown }>;
      performance_history: ReadOnly<{
        user_id: string;
        game_id: string;
        day: string;
        rounds: number;
        best_score: number;
        accuracy_sum: number;
        duration_ms_sum: number;
        best_reaction_ms: number | null;
      }>;
    };
    Views: Record<never, never>;
    Functions: {
      take_rate_limit: {
        Args: { p_bucket: string; p_limit: number; p_window_seconds: number };
        Returns: boolean;
      };
      start_round: {
        Args: {
          p_user: string;
          p_game: string;
          p_difficulty: number;
          p_seed: number;
          p_engine_version: number;
          p_seconds: number;
          p_puzzles?: string[];
        };
        Returns: { id: string; content: unknown[] | null };
      };
      finish_round: {
        Args: {
          p_user: string;
          p_session: string;
          p_score: number;
          p_points: number;
          p_accuracy: number;
          p_duration_ms: number;
          p_reaction_ms: number | null;
          p_xp: number;
          p_input_log: unknown;
        };
        Returns: { previousBest: number | null; xp: number; streak: number; challengeXp: number } | null;
      };
      reject_round: { Args: { p_user: string; p_session: string }; Returns: undefined };
      get_recent_form: { Args: Record<never, never>; Returns: RecentForm };
      pick_puzzles: { Args: { p_user: string; p_game: string; p_level: number; p_limit: number }; Returns: string[] };
      get_player_facts: { Args: { p_user: string }; Returns: PlayerFacts };
      award_achievements: { Args: { p_user: string; p_ids: string[] }; Returns: { unlocked: string[]; xp: number } };
      ensure_challenge: {
        Args: { p_cadence: string; p_starts_on: string; p_game: string; p_difficulty: number; p_seed: number; p_xp: number };
        Returns: { id: string; gameId: GameId; level: number; xp: number; startsOn: string };
      };
      start_challenge: {
        Args: { p_user: string; p_challenge: string; p_engine_version: number; p_seconds: number };
        Returns: { id: string; gameId: GameId; level: number; seed: number } | null;
      };
      get_my_attempts: { Args: { p_challenges: string[] }; Returns: Record<string, number | null> };
      get_challenge_board: { Args: { p_challenge: string; p_limit?: number }; Returns: RankingRow[] };
      get_leaderboard: { Args: { p_game?: string; p_since?: string; p_limit?: number }; Returns: RankingRow[] };
      get_ladder: { Args: { p_game?: string; p_limit?: number }; Returns: RankingRow[] };
      create_room: {
        Args: { p_user: string; p_code: string; p_game: string; p_level: number; p_public: boolean; p_max: number };
        Returns: boolean;
      };
      join_room: { Args: { p_user: string; p_code: string }; Returns: "joined" | "missing" | "full" };
      leave_room: { Args: { p_user: string; p_code: string }; Returns: undefined };
      change_room: { Args: { p_user: string; p_code: string; p_game: string; p_level: number }; Returns: boolean };
      start_match: {
        Args: {
          p_user: string;
          p_code: string;
          p_game: string;
          p_level: number;
          p_seed: number;
          p_engine_version: number;
          p_seconds: number;
          p_delay: number;
        };
        Returns: "started" | "not_host" | "busy" | "alone";
      };
      report_progress: {
        Args: { p_user: string; p_match: string; p_from: number; p_count: number; p_progress: unknown; p_score: number };
        Returns: boolean;
      };
      sync_room: { Args: { p_user: string; p_code: string }; Returns: RoomState | null };
      invite_player: { Args: { p_user: string; p_code: string; p_username: string }; Returns: undefined };
      decline_invitation: { Args: { p_user: string; p_code: string }; Returns: undefined };
      get_lobby: { Args: { p_user: string }; Returns: Lobby };
      get_performance: { Args: { p_unit: string; p_from: string }; Returns: PerformanceRow[] };
      get_personal_bests: { Args: Record<never, never>; Returns: Record<string, number> };
    };
  };
};
