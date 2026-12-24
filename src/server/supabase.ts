import "server-only";

import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { sessionCookies, supabaseConfig } from "@/lib/supabase/config";
import type { Database } from "@/lib/supabase/database.types";

function requireConfig() {
  const config = supabaseConfig();
  if (!config) throw new Error("Supabase is not configured");
  return config;
}

/** Acts as the signed-in player, so Row Level Security applies. Make a new one for each request. */
export async function createUserClient() {
  const { url, key } = requireConfig();
  const store = await cookies();
  return createServerClient<Database>(url, key, {
    cookieOptions: sessionCookies,
    cookies: {
      getAll: () => store.getAll(),
      setAll(items) {
        try {
          for (const { name, value, options } of items) store.set(name, value, options);
        } catch {
          // Pages cannot set cookies while rendering. proxy.ts has already refreshed the session.
        }
      },
    },
  });
}

export type UserClient = Awaited<ReturnType<typeof createUserClient>>;

/** Bypasses Row Level Security. Only for work the server has checked itself. */
export function createAdminClient() {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("SUPABASE_SECRET_KEY is not set");
  return createClient<Database>(requireConfig().url, secret, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
