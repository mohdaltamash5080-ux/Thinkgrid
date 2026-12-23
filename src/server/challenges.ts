import "server-only";

import { randomInt } from "node:crypto";
import { cache } from "react";
import { utcDayKey } from "@/games/pattern-iq/engine";
import { type Cadence, cadences, challengeEnds, planChallenge } from "@/lib/challenges";
import { getUserId } from "./session";
import { createAdminClient, createUserClient } from "./supabase";

/** The current challenge. The first visit of the day or week creates it, so no scheduled job is needed. */
export const getChallenge = cache(async (cadence: Cadence) => {
  const plan = planChallenge(cadence, utcDayKey(new Date()));
  const { data, error } = await createAdminClient().rpc("ensure_challenge", {
    p_cadence: cadence,
    p_starts_on: plan.startsOn,
    p_game: plan.gameId,
    p_difficulty: plan.level,
    p_seed: randomInt(2 ** 32),
    p_xp: plan.xp,
  });
  if (error) throw new Error(`Could not read the ${cadence} challenge: ${error.message}`);
  return { ...data, cadence, endsAt: challengeEnds(cadence, data.startsOn) };
});

/** A score, null for a try that was never finished, or undefined for no try yet. */
export type Attempt = number | null | undefined;

export async function getAttempts(challengeIds: string[]): Promise<Record<string, Attempt>> {
  if (!(await getUserId())) return {};
  const { data, error } = await (await createUserClient()).rpc("get_my_attempts", { p_challenges: challengeIds });
  if (error) throw new Error(`Could not read challenge attempts: ${error.message}`);
  return data;
}

export async function getCurrentChallenges() {
  const challenges = await Promise.all(cadences.map(getChallenge));
  const attempts = await getAttempts(challenges.map((c) => c.id));
  return challenges.map((challenge) => ({ ...challenge, attempt: attempts[challenge.id] }));
}
