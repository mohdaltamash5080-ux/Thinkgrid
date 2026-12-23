import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createAdminClient } from "./supabase";

interface Limit {
  /** What is being limited, such as "sign-in". */
  action: string;
  max: number;
  windowSeconds: number;
}

/** Counts one attempt and says whether it may go ahead. Addresses are hashed before they are stored. */
export async function allow({ action, max, windowSeconds }: Limit, subject: string): Promise<boolean> {
  const who = createHash("sha256").update(subject.toLowerCase()).digest("base64url").slice(0, 22);
  const { data, error } = await createAdminClient().rpc("take_rate_limit", {
    p_bucket: `${action}:${who}`,
    p_limit: max,
    p_window_seconds: windowSeconds,
  });
  if (error) throw new Error(`Rate limit check failed: ${error.message}`);
  return data;
}

/** Vercel sets this header itself, so a visitor cannot forge it there. Behind another host, check that it does the same. */
export async function clientIp(): Promise<string> {
  const forwarded = (await headers()).get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}
