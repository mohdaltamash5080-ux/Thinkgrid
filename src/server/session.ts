import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import { features } from "@/config/site";
import { createUserClient } from "./supabase";

const getClaims = cache(async () => {
  if (!features.accounts) return null;
  const { data } = await (await createUserClient()).auth.getClaims();
  return data?.claims ?? null;
});

/**
 * The signed-in player's id, or null. getClaims checks the token's signature;
 * a session read straight from cookies could have been edited by the visitor.
 */
export const getUserId = cache(async (): Promise<string | null> => (await getClaims())?.sub ?? null);

export const getUserEmail = async (): Promise<string | null> => (await getClaims())?.email ?? null;

/** Every signed-in page calls this itself. proxy.ts redirects too, but is not the lock on the door. */
export async function requireUserId(): Promise<string> {
  return (await getUserId()) ?? redirect("/sign-in");
}
