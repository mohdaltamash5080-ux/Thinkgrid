import { afterEach, expect, it, vi } from "vitest";
import { contentSecurityPolicy } from "./csp";

afterEach(() => vi.unstubAllEnvs());

it("runs only scripts it wrote, when there is a nonce", () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
  const policy = contentSecurityPolicy("n0nce");
  const scripts = /script-src ([^;]+)/.exec(policy)![1]!;
  expect(scripts).toMatch(/^'self' 'nonce-n0nce' 'sha256-[A-Za-z0-9+/]{43}='$/);
  expect(policy).toContain("connect-src 'self' https://abc.supabase.co wss://abc.supabase.co;");
  expect(policy).toContain("frame-ancestors 'none'");
});

it("never allows eval in production, or any outside address without accounts", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  expect(contentSecurityPolicy()).not.toMatch(/unsafe-eval|https?:|wss?:/);
});
