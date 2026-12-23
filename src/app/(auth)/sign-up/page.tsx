import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthPage, linkStyle } from "@/components/auth/auth-page";
import { GoogleButton } from "@/components/auth/google-button";
import { signUp } from "@/server/auth-actions";

export const metadata: Metadata = { title: "Create an account" };

export default async function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  const { next: asked } = await searchParams;
  const next = typeof asked === "string" ? asked : undefined;
  return (
    <AuthPage
      title="Create an account"
      intro={
        <>
          Already have one?{" "}
          <Link href={next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in"} className={linkStyle}>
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
        next={next}
        submit="Create account"
        pending="Creating account"
      />
    </AuthPage>
  );
}
