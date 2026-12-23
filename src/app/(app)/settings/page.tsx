import type { Metadata } from "next";
import Link from "next/link";
import { DeleteAccount, ProfileForm } from "@/components/profile/settings-forms";
import { InstallApp } from "@/components/pwa/install-app";
import { Button } from "@/components/ui/button";
import { getOwnProfile } from "@/server/profile";
import { signOut } from "@/server/auth-actions";
import { signOutEverywhere } from "@/server/profile-actions";
import { getUserEmail } from "@/server/session";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const [{ displayName, username, avatarKey, isPublic }, email] = await Promise.all([getOwnProfile(), getUserEmail()]);
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
      <section aria-labelledby="profile-title" className="mt-10">
        <h2 id="profile-title" className="text-xl font-semibold">
          Profile
        </h2>
        <ProfileForm initial={{ displayName, username, avatarKey, isPublic }} />
      </section>
      <section aria-labelledby="account-title" className="mt-14 border-t pt-10">
        <h2 id="account-title" className="text-xl font-semibold">
          Account
        </h2>
        {email && <p className="mt-2 wrap-anywhere text-muted-foreground">Signed in as {email}</p>}
        <div className="mt-6 flex flex-wrap gap-3">
          <form action={signOut} className="md:hidden">
            <Button type="submit" variant="outline">
              Sign out
            </Button>
          </form>
          <Button variant="outline" asChild>
            <Link href="/reset-password">Change password</Link>
          </Button>
          <form action={signOutEverywhere}>
            <Button type="submit" variant="outline">
              Sign out on every device
            </Button>
          </form>
        </div>
      </section>
      <InstallApp className="mt-14 border-t pt-10" />
      <section aria-labelledby="delete-title" className="mt-14 border-t pt-10">
        <h2 id="delete-title" className="mb-5 text-xl font-semibold">
          Delete account
        </h2>
        <DeleteAccount username={username} />
      </section>
    </>
  );
}
