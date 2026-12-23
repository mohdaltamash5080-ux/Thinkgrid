"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { profileSchema, type ProfileState } from "@/lib/profile-forms";
import { allow } from "./rate-limit";
import { requireUserId } from "./session";
import { createAdminClient, createUserClient } from "./supabase";

const UNAVAILABLE = "We couldn't reach the server. Try again in a moment.";

export async function saveProfile(_: ProfileState, form: FormData): Promise<ProfileState> {
  const userId = await requireUserId();
  const parsed = profileSchema.safeParse({
    displayName: form.get("displayName"),
    username: form.get("username"),
    avatarKey: form.get("avatarKey"),
    isPublic: form.get("isPublic") === "on",
  });
  if (!parsed.success) {
    const fields: NonNullable<ProfileState["fields"]> = {};
    for (const issue of parsed.error.issues) {
      const name = issue.path[0];
      if (name === "displayName" || name === "username") fields[name] ??= issue.message;
    }
    return Object.keys(fields).length ? { fields } : { error: "Something in the form isn't valid. Reload the page and try again." };
  }

  const { displayName, username, avatarKey, isPublic } = parsed.data;
  try {
    if (!(await allow({ action: "save-profile", max: 20, windowSeconds: 3600 }, userId))) {
      return { error: "You've changed your profile a lot this hour. Try again later." };
    }
    // As the player, so Row Level Security has the final say.
    const { error } = await (await createUserClient())
      .from("profiles")
      .update({ display_name: displayName, username, avatar_key: avatarKey, is_public: isPublic })
      .eq("id", userId);
    if (error?.code === "23505") return { fields: { username: "Someone already has that username." } };
    if (error) throw new Error(error.message);
  } catch (error) {
    console.error("Saving a profile failed", error instanceof Error ? error.message : error);
    return { error: UNAVAILABLE };
  }
  revalidatePath("/", "layout");
  return { saved: true };
}

export async function signOutEverywhere(): Promise<void> {
  await requireUserId();
  await (await createUserClient()).auth.signOut({ scope: "global" });
  redirect("/sign-in");
}

/** Removes the account and, through the foreign keys, everything recorded under it. */
export async function deleteAccount(_: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const userId = await requireUserId();
  const supabase = await createUserClient();
  try {
    const { data, error } = await supabase.from("profiles").select("username").eq("id", userId).single();
    if (error) throw new Error(error.message);
    // Checked here as well as in the page, since a form can be sent without one.
    if (form.get("confirm") !== data.username) return { error: `Type ${data.username} exactly to delete your account.` };
    const removed = await createAdminClient().auth.admin.deleteUser(userId);
    if (removed.error) throw removed.error;
  } catch (error) {
    console.error("Deleting an account failed", error instanceof Error ? error.message : error);
    return { error: UNAVAILABLE };
  }
  // The account is gone, so this only clears the cookies.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/");
}
