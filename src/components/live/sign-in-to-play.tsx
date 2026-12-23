import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Scores and ratings belong to an account, so a match needs one. */
export function SignInToPlay({ code }: { code?: string }) {
  const next = encodeURIComponent(code ? `/live/${code}` : "/live");
  return (
    <div className="max-w-xl">
      <h1 className="text-3xl font-semibold tracking-tight">{code ? `You're invited to room ${code}` : "Live matches"}</h1>
      <p className="mt-3 leading-relaxed text-muted-foreground">
        Everyone in a room gets the same puzzle at the same moment, and the highest score wins. Matches need an account, so
        there&apos;s someone to give the result to.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button asChild>
          <Link href={`/sign-in?next=${next}`}>Sign in to play</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href={`/sign-up?next=${next}`}>Create an account</Link>
        </Button>
      </div>
    </div>
  );
}
