/**
 * Keeps a "where to go next" value on this site. Without it, a crafted sign-in
 * link could send someone to another site straight after they sign in.
 */
export function safePath(value: unknown, fallback = "/dashboard"): string {
  if (typeof value !== "string" || !value.startsWith("/")) return fallback;
  try {
    const base = "http://internal.invalid";
    const url = new URL(value, base);
    return url.origin === base ? url.pathname + url.search + url.hash : fallback;
  } catch {
    return fallback;
  }
}
