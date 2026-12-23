import Link from "next/link";
import { Button } from "@/components/ui/button";
import { features } from "@/config/site";
import { signOut } from "@/server/auth-actions";
import { AppNav } from "./app-nav";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

export function AppHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header data-chrome className="border-b pt-[env(safe-area-inset-top)]">
      <div className="safe-x mx-auto max-w-6xl">
        <div className="flex h-16 items-center justify-between gap-6">
          <div className="flex items-center gap-8">
            <Link href={signedIn ? "/dashboard" : "/"} aria-label={signedIn ? "ThinkGrid dashboard" : "ThinkGrid home"}>
              <Logo />
            </Link>
            <AppNav signedIn={signedIn} className="max-md:hidden" />
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <ThemeToggle />
            {signedIn ? (
              // On phones this lives in Settings, away from stray thumbs.
              <form action={signOut} className="max-md:hidden">
                <Button type="submit" variant="outline" className="px-4">
                  Sign out
                </Button>
              </form>
            ) : (
              features.accounts && (
                <Button variant="outline" asChild className="px-4">
                  <Link href="/sign-in">Sign in</Link>
                </Button>
              )
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
