"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { avatarKeys } from "@/config/avatars";
import type { ProfileState, ProfileValues } from "@/lib/profile-forms";
import { deleteAccount, saveProfile } from "@/server/profile-actions";
import { Avatar } from "./avatar";

export function ProfileForm({ initial }: { initial: Omit<ProfileValues, "avatarKey"> & { avatarKey: string } }) {
  const [state, action, busy] = useActionState<ProfileState, FormData>(saveProfile, {});
  // Kept here because React clears uncontrolled fields after every submit, even a rejected one.
  const [values, setValues] = useState(initial);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.fields) form.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  return (
    <form ref={form} action={action} noValidate className="mt-6 max-w-lg space-y-6">
      <Field
        name="displayName"
        label="Name"
        autoComplete="nickname"
        value={values.displayName}
        onChange={(event) => setValues({ ...values, displayName: event.target.value })}
        error={state.fields?.displayName}
      />
      <Field
        name="username"
        label="Username"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={values.username}
        onChange={(event) => setValues({ ...values, username: event.target.value })}
        error={state.fields?.username}
        hint="3 to 20 letters, numbers or underscores."
      />
      <fieldset>
        <legend className="text-[0.9375rem] font-medium">Picture</legend>
        <div className="mt-3 grid w-fit grid-cols-6 gap-2">
          {avatarKeys.map((key, i) => (
            <label
              key={key}
              className="cursor-pointer rounded-control border-2 border-transparent p-1 has-checked:border-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
            >
              <input
                type="radio"
                name="avatarKey"
                value={key}
                checked={values.avatarKey === key}
                onChange={() => setValues({ ...values, avatarKey: key })}
                aria-label={`Pattern ${i + 1}`}
                className="sr-only"
              />
              <Avatar avatarKey={key} />
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex gap-3">
        <input
          id="isPublic"
          name="isPublic"
          type="checkbox"
          checked={values.isPublic}
          onChange={(event) => setValues({ ...values, isPublic: event.target.checked })}
          aria-describedby="public-note"
          className="mt-1 size-4 shrink-0 accent-primary"
        />
        <div>
          <label htmlFor="isPublic" className="font-medium">
            Show me on leaderboards
          </label>
          <p id="public-note" className="mt-0.5 text-[0.9375rem] text-muted-foreground">
            When this is off, only you can see your name, picture and place.
          </p>
        </div>
      </div>
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving" : "Save profile"}
        </Button>
        <p role="status" className={state.error ? "text-danger" : "text-muted-foreground"}>
          {!busy && (state.error ?? (state.saved ? "Profile saved" : ""))}
        </p>
      </div>
    </form>
  );
}

export function DeleteAccount({ username }: { username: string }) {
  const [state, action, busy] = useActionState<{ error?: string }, FormData>(deleteAccount, {});
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");

  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        Delete account
      </Button>
    );
  }
  return (
    <form action={action} className="max-w-lg space-y-4 rounded-xl border border-danger p-6">
      <p className="leading-relaxed">
        This deletes your profile, scores, streak and achievements for good. It can&apos;t be undone, and nobody can
        bring them back.
      </p>
      <Field
        name="confirm"
        label={`Type ${username} to confirm`}
        autoComplete="off"
        autoFocus
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        error={state.error}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy || typed !== username} className="bg-danger text-background hover:bg-danger/85">
          {busy ? "Deleting" : "Delete account for good"}
        </Button>
        <Button variant="outline" onClick={() => setOpen(false)}>
          Keep account
        </Button>
      </div>
    </form>
  );
}
