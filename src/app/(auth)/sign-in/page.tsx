import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthPage, linkStyle } from "@/components/auth/auth-page";
import { GoogleButton } from "@/components/auth/google-button";
import { signIn } from "@/server/auth-actions";

export const metadata: Metadata = { title: "Sign in" };

const problems: Record<string, string> = {
  link: "That link has expired, was already used, or was opened in a different browser. If you were confirming your email, try signing in now. If you were resetting your password, ask for a new link.",
  google: "Google sign-in isn't available right now. Use your email instead.",
};

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { problem, next: asked } = await searchParams;
  const next = typeof asked === "string" ? asked : undefined;
  const message = typeof problem === "string" ? problems[problem] : undefined;

  return (
    <AuthPage
      title="Sign in"
      intro={
        <>
          New here?{" "}
          <Link href={next ? `/sign-up?next=${encodeURIComponent(next)}` : "/sign-up"} className={linkStyle}>
            Create an account
          </Link>
        </>
      }
    >
      {message && (
        <p role="alert" className="mb-6 rounded-control border border-danger p-3 text-[0.9375rem] leading-relaxed">
          {message}
        </p>
      )}
      <GoogleButton />
      <AuthForm action={signIn} fields={["email", "password"]} submit="Sign in" pending="Signing in" next={next}>
        <Link href="/forgot-password" className={`${linkStyle} inline-block text-[0.9375rem]`}>
          Forgot your password?
        </Link>
      </AuthForm>
    </AuthPage>
  );
}
