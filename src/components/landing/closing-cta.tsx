import Link from "next/link";
import { Button } from "@/components/ui/button";

export function ClosingCta() {
  return (
    <section aria-labelledby="cta-title" className="border-t bg-surface">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-5 py-14 sm:px-8 md:flex-row md:items-center">
        <div>
          <h2 id="cta-title" className="text-2xl font-semibold tracking-tight">
            Pick a game and start
          </h2>
          <p className="mt-2 text-muted-foreground">No account needed. Sign up when you want to keep your scores.</p>
        </div>
        <Button asChild>
          <Link href="/games">See all games</Link>
        </Button>
      </div>
    </section>
  );
}
