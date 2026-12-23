import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthPage } from "@/components/auth/auth-page";
import { resetPassword } from "@/server/auth-actions";
import { requireUserId } from "@/server/session";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage() {
  await requireUserId();
  return (
    <AuthPage title="Choose a new password" intro="Saving it signs you out on your other devices.">
      <AuthForm action={resetPassword} fields={["password"]} newPassword submit="Save password" pending="Saving" />
    </AuthPage>
  );
}
