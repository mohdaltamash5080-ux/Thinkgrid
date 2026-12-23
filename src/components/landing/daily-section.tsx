import { DailyPuzzle } from "@/components/games/daily-puzzle";

export function DailySection() {
  return (
    <section id="today" aria-labelledby="today-title" className="border-t bg-surface">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 md:py-24 lg:grid-cols-[1fr_32rem] lg:gap-20">
        <div>
          <h2 id="today-title" className="text-3xl font-semibold tracking-tight">
            Today&apos;s puzzle
          </h2>
          <p className="mt-3 max-w-[44ch] text-muted-foreground">
            One Pattern IQ sequence a day, the same for everyone. Find the rule, then choose the missing piece.
            With an account you also get a daily and a weekly challenge, each with one try and its own ranking.
          </p>
        </div>
        <DailyPuzzle />
      </div>
    </section>
  );
}
