import Link from "next/link";
import { GameSpecimen } from "@/components/games/game-specimen";
import { Button } from "@/components/ui/button";
import { games, playPath } from "@/config/games";
import { cn } from "@/lib/utils";

/** One continuous board: cells share hairlines, and the first two games take the wide ones. */
export function GamesSection() {
  return (
    <section id="games" aria-labelledby="games-title" className="border-t">
      <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 md:py-24">
        <h2 id="games-title" className="text-3xl font-semibold tracking-tight">
          Eight games, five skills
        </h2>
        <p className="mt-3 max-w-[60ch] text-muted-foreground">
          Every game has eight levels, suggests the next one from how you do, and works without an account.
        </p>

        <ul className="mt-10 grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-6">
          {games.map((game, i) => (
            <li
              key={game.id}
              className={cn("flex flex-col p-6", i < 2 ? "bg-surface lg:col-span-3 lg:p-8" : "bg-background lg:col-span-2")}
            >
              <GameSpecimen id={game.id} />
              <div className="mt-4 flex items-baseline justify-between gap-4">
                <h3 className={cn("font-semibold", i < 2 ? "text-xl" : "text-lg")}>{game.name}</h3>
                <span className="text-sm text-muted-foreground">{game.skill}</span>
              </div>
              <p className="mt-1.5 max-w-[48ch] text-muted-foreground">{game.description}</p>
              <div className="mt-auto pt-6">
                <Button variant="outline" asChild>
                  <Link href={playPath(game.id)} aria-label={`Play ${game.name}`}>
                    Play
                  </Link>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
