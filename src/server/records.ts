import "server-only";

import type { GameId } from "@/config/games";
import type { RecentForm } from "@/lib/summary";
import { getUserId } from "./session";
import { createUserClient } from "./supabase";

export type PersonalBests = Partial<Record<GameId, number>>;

/** Best score in each game, or null when signed out. */
export async function getPersonalBests(): Promise<PersonalBests | null> {
  if (!(await getUserId())) return null;
  const { data, error } = await (await createUserClient()).rpc("get_personal_bests");
  if (error) throw new Error(`Could not read personal bests: ${error.message}`);
  return data;
}

/** Recent rounds in each game, newest first, for choosing levels. */
export async function getRecentForm(): Promise<RecentForm> {
  if (!(await getUserId())) return {};
  const { data, error } = await (await createUserClient()).rpc("get_recent_form");
  if (error) throw new Error(`Could not read recent rounds: ${error.message}`);
  return data;
}

/** What the start screen of one game needs. */
export async function getGameRecord(gameId: GameId) {
  const signedIn = (await getUserId()) !== null;
  const [bests, form] = await Promise.all([getPersonalBests(), getRecentForm()]);
  return { signedIn, best: bests?.[gameId] ?? null, form: form[gameId] ?? [] };
}
