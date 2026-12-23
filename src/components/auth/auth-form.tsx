"use client";

import { type ReactNode, useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { FormState } from "@/lib/auth-forms";

type FieldName = "displayName" | "email" | "password";

interface AuthFormProps {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  fields: readonly FieldName[];
  submit: string;
  pending: string;
  /** True where the password is being chosen, false where it is being entered. */
  newPassword?: boolean;
  /** Where to go afterwards. The server checks that it is on this site. */
  next?: string;
  children?: ReactNode;
}

export function AuthForm({ action, fields, submit, pending, newPassword = false, next, children }: AuthFormProps) {
  const [state, dispatch, busy] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);

  // After a rejected submit, put the cursor where the problem is.
  useEffect(() => {
    if (state.fields) form.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  if (state.done) {
    return (
      <p role="status" className="rounded-control border bg-surface p-4 leading-relaxed">
        {state.done}
      </p>
    );
  }

  return (
    // noValidate: the server's messages are clearer than the browser's, and identical everywhere.
    <form ref={form} action={dispatch} noValidate className="space-y-5">
      {next && <input type="hidden" name="next" value={next} />}
      {state.error && (
        <p role="alert" className="rounded-control border border-danger p-3 text-[0.9375rem]">
          {state.error}
        </p>
      )}
      {fields.includes("displayName") && (
        <Field
          name="displayName"
          label="Name"
          autoComplete="nickname"
          maxLength={40}
          defaultValue={state.values?.displayName}
          error={state.fields?.displayName}
          hint="Shown to other players. It doesn't have to be your real name."
        />
      )}
      {fields.includes("email") && (
        <Field
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          defaultValue={state.values?.email}
          error={state.fields?.email}
        />
      )}
      {fields.includes("password") && (
        <Field
          name="password"
          label={newPassword ? "New password" : "Password"}
          type="password"
          autoComplete={newPassword ? "new-password" : "current-password"}
          error={state.fields?.password}
          hint={newPassword ? "At least 10 characters." : undefined}
        />
      )}
      {children}
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? pending : submit}
      </Button>
    </form>
  );
}
