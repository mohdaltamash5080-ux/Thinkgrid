import type { ReviewItem } from "@/games/core/engine";

/** What the browser and the rounds API say to each other. */
export interface StartedRound {
  id: string;
  level: number;
  puzzle: unknown;
}

export interface RoundResult {
  score: number;
  accuracy: number;
  durationMs: number;
  medianReactionMs?: number;
  review?: readonly ReviewItem[];
  /** Only for signed-in players, whose rounds are saved. */
  saved?: {
    /** XP for the round and any challenge. Achievements add their own. */
    xpGained: number;
    xp: number;
    streak: number;
    previousBest: number | null;
    /** Ids of achievements this round unlocked. */
    unlocked: readonly string[];
  };
}

export type RoundErrorCode = "signed_out" | "too_many" | "bad_request" | "closed" | "already_played" | "implausible" | "unavailable"
  | "no_explanation" | "room_missing" | "room_full" | "not_host" | "not_enough" | "not_ready";

export interface RoundErrorBody {
  error: { code: RoundErrorCode; message: string };
}
