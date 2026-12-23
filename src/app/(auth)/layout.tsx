import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { generatePattern, levelConfig } from "@/games/memory-matrix/engine";
import { cn } from "@/lib/utils";

// A level 9 board, half solved.
const board = levelConfig(9);
const targets = generatePattern(9, board);

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="flex flex-col px-5 sm:px-8">
        <header className="flex h-16 items-center justify-between">
          <Link href="/" aria-label="ThinkGrid home">
            <Logo />
          </Link>
          <ThemeToggle />
        </header>
        <main id="main" className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          {children}
        </main>
      </div>
      <div aria-hidden className="hidden items-center justify-center border-l bg-surface p-16 lg:flex">
        <div className="grid w-full max-w-md gap-1.5" style={{ gridTemplateColumns: `repeat(${board.size}, 1fr)` }}>
          {Array.from({ length: board.size ** 2 }, (_, tile) => {
            const order = targets.indexOf(tile);
            return (
              <span
                key={tile}
                className={cn("aspect-square rounded-tile bg-tile", order >= 0 && (order % 2 ? "bg-primary" : "bg-signal"))}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
