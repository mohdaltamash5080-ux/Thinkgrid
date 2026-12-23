import type { EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { features, site } from "@/config/site";
import { safePath } from "@/lib/safe-path";
import { createUserClient } from "@/server/supabase";

const emailTypes: readonly string[] = ["signup", "recovery", "email"] satisfies EmailOtpType[];
const isEmailType = (value: string | null): value is EmailOtpType => value !== null && emailTypes.includes(value);

/**
 * Where Google and emailed links land. `code` works only in the browser that
 * asked for it. `token_hash` works on any device, and needs the email templates
 * described in the README.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const go = (path: string) => NextResponse.redirect(new URL(path, site.url));
  if (!features.accounts) return go("/sign-in");

  const supabase = await createUserClient();
  const next = safePath(params.get("next"));
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type");

  if (code) {
    const flowId = params.get("sb_flow_id");
    const { error } = await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
    if (!error) return go(next);
  } else if (tokenHash && isEmailType(type)) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return go(type === "recovery" ? "/reset-password" : next);
  }

  return go("/sign-in?problem=link");
}
