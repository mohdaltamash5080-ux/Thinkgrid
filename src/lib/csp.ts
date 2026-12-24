import { createHash } from "node:crypto";
import { THEME_SCRIPT } from "./theme";

const themeHash = `'sha256-${createHash("sha256").update(THEME_SCRIPT).digest("base64")}'`;

/**
 * What a page may load and talk to. With a nonce, only scripts this server wrote
 * for this one reply can run, so injected markup is inert. Prerendered pages have
 * no reply of their own to put a nonce in. They hold no player's data, and get
 * the looser rule for inline scripts with everything else the same.
 */
export function contentSecurityPolicy(nonce?: string): string {
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";
  const socket = supabase.replace(/^http/, "ws");
  const dev = process.env.NODE_ENV === "development" ? "'unsafe-eval'" : "";
  const rules: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", ...(nonce ? [`'nonce-${nonce}'`, themeHash] : ["'unsafe-inline'"]), dev],
    // Motion and the charts set style attributes, which cannot carry a nonce.
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    "connect-src": ["'self'", supabase, socket],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    // Google sign-in starts as a form and is redirected through Supabase.
    "form-action": ["'self'", supabase, supabase && "https://accounts.google.com"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(rules).map(([name, values]) => `${name} ${values.filter(Boolean).join(" ")}`).join("; ");
}
