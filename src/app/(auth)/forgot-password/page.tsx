import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthPage, linkStyle } from "@/components/auth/auth-page";
import { requestPasswordReset } from "@/server/auth-actions";

export const metadata: Metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <AuthPage title="Reset your password" intro="Enter your email and we'll send a link to choose a new password.">
      <AuthForm action={requestPasswordReset} fields={["email"]} submit="Send link" pending="Sending link" />
      <p className="mt-6">
        <Link href="/sign-in" className={linkStyle}>
          Back to sign in
        </Link>
      </p>
    </AuthPage>
  );
}
