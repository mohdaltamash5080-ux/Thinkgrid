import { site } from "@/config/site";
import type { CookieOptions } from "@supabase/ssr";

/**
 * Only the server reads the session, so page scripts are kept away from it. The
 * library leaves it readable by default, for sites that sign in from the browser.
 */
export const sessionCookies = {
  httpOnly: true,
  sameSite: "lax",
  secure: site.url.startsWith("https://"),
} satisfies CookieOptions;

/** Public connection details. Written out in full because Next.js inlines them at build time. */
export function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}
