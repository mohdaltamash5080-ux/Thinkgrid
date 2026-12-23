import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthPage, linkStyle } from "@/components/auth/auth-page";
import { GoogleButton } from "@/components/auth/google-button";
import { signUp } from "@/server/auth-actions";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUpPage() {
  return (
    <AuthPage
      title="Create an account"
      intro={
        <>
          Already have one?{" "}
          <Link href="/sign-in" className={linkStyle}>
            Sign in
          </Link>
        </>
      }
    >
      <GoogleButton />
      <AuthForm
        action={signUp}
        fields={["displayName", "email", "password"]}
        newPassword
        submit="Create account"
        pending="Creating account"
      />
    </AuthPage>
  );
}
