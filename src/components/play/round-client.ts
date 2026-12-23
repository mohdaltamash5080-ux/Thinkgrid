import type { GameId } from "@/config/games";
import { scoreFor } from "@/games/core/engine";
import { loadEngine } from "@/games/loaders";
import type { RoundErrorBody, RoundErrorCode, RoundResult, StartedRound } from "@/lib/round-api";

export class RoundRequestError extends Error {
  constructor(
    readonly code: RoundErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface Round {
  puzzle: unknown;
  finish(moves: unknown): Promise<RoundResult>;
  /** Asks for a second explanation of one wrong answer. Only for saved rounds. */
  explain?(question: number): Promise<string>;
}

export async function post<T>(url: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new RoundRequestError("unavailable", "We couldn't reach the server. Check your connection, then try again.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (response.ok) return data as T;
  const error = (data as RoundErrorBody | null)?.error;
  throw new RoundRequestError(error?.code ?? "unavailable", error?.message ?? "Something went wrong on the server. Try again in a moment.");
}

/** Signed in: the server deals and scores, and never sends the seed. */
async function savedRound(request: { gameId: GameId; level: number } | { challengeId: string }): Promise<Round> {
  const { id, puzzle } = await post<StartedRound>("/api/rounds", request);
  return {
    puzzle,
    finish: (moves) => post<RoundResult>(`/api/rounds/${id}`, { moves }),
    explain: async (question) => (await post<{ text: string }>(`/api/rounds/${id}/explain`, { question })).text,
  };
}

/** Signed out: everything happens here and nothing is kept. */
async function guestRound(gameId: GameId, level: number): Promise<Round> {
  const engine = await loadEngine(gameId);
  const round = engine.deal(crypto.getRandomValues(new Uint32Array(1))[0]!, level);
  return {
    puzzle: engine.present(round),
    async finish(moves) {
      const { quality, accuracy, durationMs, medianReactionMs, review } = engine.grade(round, moves);
      return { score: scoreFor(level, quality), accuracy, durationMs, medianReactionMs, review };
    },
  };
}

export const beginRound = (gameId: GameId, level: number, signedIn: boolean) =>
  signedIn ? savedRound({ gameId, level }) : guestRound(gameId, level);

export const beginChallenge = (challengeId: string) => savedRound({ challengeId });
