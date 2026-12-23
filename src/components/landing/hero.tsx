"use client";

import { MemoryMatrixBoard } from "@/components/games/memory-matrix-board";
import { useMemoryMatrix } from "@/components/games/use-memory-matrix";
import { Button } from "@/components/ui/button";

export function Hero() {
  const game = useMemoryMatrix();

  const play = () => {
    game.start();
    document.getElementById("play")?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-12 sm:px-8 md:py-20 lg:grid-cols-[1fr_27rem] lg:gap-20">
      <div>
        <h1 className="text-[2.75rem] leading-[1.05] font-semibold tracking-[-0.035em] sm:text-[3.5rem]">
          Think.
          <br />
          Solve.
          <br />
          Evolve.
        </h1>
        <p className="mt-6 max-w-[46ch] text-lg leading-relaxed text-muted-foreground">
          ThinkGrid is a set of short games for memory, logic, arithmetic and reaction time. This one is Memory Matrix:
          watch the tiles light up, then rebuild the pattern once they go dark.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button onClick={play}>Play Memory Matrix</Button>
          <Button variant="outline" asChild>
            <a href="#today">Solve today&apos;s puzzle</a>
          </Button>
        </div>
      </div>
      <div className="flex justify-center lg:justify-end">
        <MemoryMatrixBoard game={game} />
      </div>
    </div>
  );
}
