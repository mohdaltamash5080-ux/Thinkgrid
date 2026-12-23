import { z } from "zod";

/**
 * Accounts are all or nothing. With no Supabase variables the site runs without
 * accounts; with all three it runs with them. Anything between is a mistake,
 * and next.config.ts stops the build rather than letting sign-in break later.
 */
const names = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"] as const;

const optional = z.string().trim().optional().transform((v) => v || undefined);

/** True for new-style secret keys and for the older service_role JWT. */
export function isPrivilegedKey(key: string): boolean {
  if (key.startsWith("sb_secret_")) return true;
  const payload = key.split(".")[1];
  if (!payload) return false;
  try {
    const claims: unknown = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof claims === "object" && claims !== null && "role" in claims && claims.role === "service_role";
  } catch {
    return false;
  }
}

const schema = z
  .object({
    NEXT_PUBLIC_SITE_URL: optional.pipe(z.url({ protocol: /^https?$/ }).optional()),
    NEXT_PUBLIC_SUPABASE_URL: optional.pipe(z.url({ protocol: /^https?$/ }).optional()),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optional,
    SUPABASE_SECRET_KEY: optional,
    GEMINI_DAILY_LIMIT: optional.pipe(z.string().regex(/^\d{1,6}$/, "must be a whole number").optional()),
  })
  .superRefine((env, ctx) => {
    const missing = names.filter((name) => !env[name]);
    if (missing.length > 0 && missing.length < names.length) {
      for (const name of missing) {
        ctx.addIssue({ code: "custom", path: [name], message: "is missing. Set all three Supabase variables, or none." });
      }
    }
    if (env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY && isPrivilegedKey(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)) {
      ctx.addIssue({
        code: "custom",
        path: ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"],
        message: "holds a secret key, which would be sent to every visitor. Use the publishable key, and replace this one in Supabase if it was ever deployed.",
      });
    }
  });

/** Throws with the variable names and what to fix. Never includes a value. */
export function checkEnv(env: Record<string, string | undefined>): void {
  const result = schema.safeParse(env);
  const lines = (result.error?.issues ?? []).map((issue) => `  ${issue.path.join(".")}: ${issue.message}`);
  // Next.js copies NEXT_PUBLIC_ variables into the pages it sends out.
  for (const [name, value] of Object.entries(env)) {
    if (value && /^NEXT_PUBLIC_.*(GEMINI|SECRET|SERVICE_ROLE)/i.test(name)) {
      lines.push(`  ${name}: would be sent to every visitor. Remove NEXT_PUBLIC_ from the name.`);
    }
  }
  if (lines.length === 0) return;
  throw new Error(`Environment variables need fixing (see .env.example):\n${lines.join("\n")}`);
}
