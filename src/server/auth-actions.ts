"use server";

import type { AuthError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { features, site } from "@/config/site";
import { safePath } from "@/lib/safe-path";
import { forgotSchema, type FormState, resetSchema, signInSchema, signUpSchema } from "@/lib/auth-forms";
import { allow, clientIp } from "./rate-limit";
import { getUserId } from "./session";
import { createUserClient } from "./supabase";

const HOUR = 3600;
const limits = {
  signIn: { action: "sign-in", max: 20, windowSeconds: 600 },
  signUp: { action: "sign-up", max: 10, windowSeconds: HOUR },
  resetByIp: { action: "reset-ip", max: 10, windowSeconds: HOUR },
  // By address as well, so nobody can fill another person's inbox.
  emailByAddress: { action: "email-to", max: 4, windowSeconds: HOUR },
} as const;

const UNAVAILABLE = "Accounts aren't responding right now. Try again in a minute.";
const TOO_MANY = "Too many attempts from this connection. Wait a few minutes, then try again.";
const callback = (next: string) => `${site.url}/auth/callback?next=${encodeURIComponent(next)}`;

const messages: Record<string, string> = {
  invalid_credentials: "That email and password don't match an account.",
  email_not_confirmed:
    "Confirm your email first, using the link we sent. If you've lost it, sign up again with the same address to get a new one.",
  user_already_exists: "An account with this email already exists. Sign in instead.",
  email_exists: "An account with this email already exists. Sign in instead.",
  weak_password: "That password is too easy to guess. Try a longer one.",
  same_password: "That's your current password. Choose a different one.",
  over_email_send_rate_limit: "We've sent several emails already. Wait a few minutes, then try again.",
  over_request_rate_limit: TOO_MANY,
  signup_disabled: "New accounts are closed at the moment.",
  email_address_invalid: "We can't send email to that address. Try another one.",
};

function explain(error: AuthError): string {
  const known = error.code ? messages[error.code] : undefined;
  if (!known) console.error("Auth request failed", { code: error.code, status: error.status });
  return known ?? UNAVAILABLE;
}

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

function read<T extends z.ZodType>(schema: T, form: FormData) {
  const raw = {
    displayName: text(form, "displayName"),
    email: text(form, "email"),
    password: text(form, "password"),
  };
  const values = { displayName: raw.displayName, email: raw.email };
  const result = schema.safeParse(raw);
  if (result.success) return { data: result.data as z.output<T>, values };
  const fields: NonNullable<FormState["fields"]> = {};
  for (const issue of result.error.issues) fields[issue.path[0] as keyof typeof fields] ??= issue.message;
  return { state: { fields, values } satisfies FormState };
}

/** Turns an outage into a message on the form instead of a crashed page. */
async function guarded(values: FormState["values"], work: () => Promise<FormState>): Promise<FormState> {
  if (!features.accounts) return { error: "Accounts aren't set up on this copy of ThinkGrid.", values };
  try {
    return { values, ...(await work()) };
  } catch (error) {
    console.error("Auth action failed", error instanceof Error ? error.message : error);
    return { error: UNAVAILABLE, values };
  }
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const input = read(signInSchema, form);
  if (input.state) return input.state;
  const state = await guarded(input.values, async () => {
    if (!(await allow(limits.signIn, await clientIp()))) return { error: TOO_MANY };
    const { error } = await (await createUserClient()).auth.signInWithPassword(input.data);
    return error ? { error: explain(error) } : {};
  });
  // Outside guarded(): redirect works by throwing, and must not be caught.
  return state.error ? state : redirect(safePath(form.get("next")));
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const input = read(signUpSchema, form);
  if (input.state) return input.state;
  const { email, password, displayName } = input.data;
  let signedIn = false;
  const state = await guarded(input.values, async () => {
    if (!(await allow(limits.signUp, await clientIp()))) return { error: TOO_MANY };
    if (!(await allow(limits.emailByAddress, email))) return { error: messages.over_email_send_rate_limit };
    const { data, error } = await (await createUserClient()).auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName }, emailRedirectTo: callback(safePath(form.get("next"))) },
    });
    if (error) return { error: explain(error) };
    signedIn = Boolean(data.session);
    // The same words whether or not the address already has an account.
    return { done: `Open the link we sent to ${email} to finish creating your account.` };
  });
  // There is already a session when the project has email confirmation turned off.
  return signedIn ? redirect(safePath(form.get("next"))) : state;
}

export async function signInWithGoogle(): Promise<void> {
  let url: string | null = null;
  if (features.accounts && features.google) {
    const { data } = await (await createUserClient()).auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callback("/dashboard") },
    });
    url = data.url;
  }
  redirect(url ?? "/sign-in?problem=google");
}

export async function requestPasswordReset(_: FormState, form: FormData): Promise<FormState> {
  const input = read(forgotSchema, form);
  if (input.state) return input.state;
  const { email } = input.data;
  return guarded(input.values, async () => {
    if (!(await allow(limits.resetByIp, await clientIp()))) return { error: TOO_MANY };
    if (!(await allow(limits.emailByAddress, email))) return { error: messages.over_email_send_rate_limit };
    const { error } = await (await createUserClient()).auth.resetPasswordForEmail(email, {
      redirectTo: callback("/reset-password"),
    });
    if (error) return { error: explain(error) };
    return { done: `If ${email} has an account, a link to choose a new password is on its way.` };
  });
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const input = read(resetSchema, form);
  if (input.state) return input.state;
  const state = await guarded({}, async () => {
    if (!(await getUserId())) return { error: "This link has expired. Ask for a new one." };
    const { auth } = await createUserClient();
    const { error } = await auth.updateUser({ password: input.data.password });
    if (error) return { error: explain(error) };
    // Whoever else was signed in with the old password no longer should be.
    await auth.signOut({ scope: "others" });
    return {};
  });
  return state.error ? state : redirect("/dashboard");
}

export async function signOut(): Promise<void> {
  if (features.accounts) await (await createUserClient()).auth.signOut({ scope: "local" });
  redirect("/");
}
