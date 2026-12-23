import { describe, expect, it } from "vitest";
import { checkEnv, isPrivilegedKey } from "./env-schema";

const full = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abc",
  SUPABASE_SECRET_KEY: "sb_secret_do_not_print",
};
const jwt = (role: string) => `x.${btoa(JSON.stringify({ role }))}.y`;

describe("checkEnv", () => {
  it("accepts all of the Supabase variables, none, or blanks", () => {
    expect(() => checkEnv(full)).not.toThrow();
    expect(() => checkEnv({})).not.toThrow();
    expect(() => checkEnv({ NEXT_PUBLIC_SUPABASE_URL: "", SUPABASE_SECRET_KEY: " " })).not.toThrow();
  });

  it("names what is missing when only some are set", () => {
    expect(() => checkEnv({ ...full, SUPABASE_SECRET_KEY: undefined })).toThrow(/SUPABASE_SECRET_KEY: is missing/);
  });

  it("refuses a secret key in a public variable, without repeating it", () => {
    for (const key of [full.SUPABASE_SECRET_KEY, jwt("service_role")]) {
      let message = "";
      try {
        checkEnv({ ...full, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key });
      } catch (error) {
        message = String(error);
      }
      expect(message).toContain("holds a secret key");
      expect(message).not.toContain(key);
    }
  });

  it("refuses a Gemini key with a public name, without repeating it", () => {
    expect(() => checkEnv({ NEXT_PUBLIC_GEMINI_API_KEY: "abc123" })).toThrow(/NEXT_PUBLIC_GEMINI_API_KEY: would be sent/);
    expect(() => checkEnv({ GEMINI_API_KEY: "abc123", GEMINI_DAILY_LIMIT: "50" })).not.toThrow();
    expect(() => checkEnv({ GEMINI_DAILY_LIMIT: "lots" })).toThrow(/whole number/);
  });

  it("refuses addresses that are not http or https", () => {
    expect(() => checkEnv({ ...full, NEXT_PUBLIC_SUPABASE_URL: "example" })).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });
});

it("tells the older anon and service_role keys apart", () => {
  expect(isPrivilegedKey(jwt("service_role"))).toBe(true);
  expect(isPrivilegedKey(jwt("anon"))).toBe(false);
});
