"use client";

import { useState, useSyncExternalStore } from "react";
import { GameShell } from "@/components/play/game-shell";
import { Logo } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { findGame, type GameId, games } from "@/config/games";

const subscribe = (listener: () => void) => {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
};

export function OfflineGames() {
  const [picked, setPicked] = useState<GameId | null>(null);
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => false);

  return (
    <>
      <header data-chrome className="border-b pt-[env(safe-area-inset-top)]">
        <div className="safe-x mx-auto flex h-16 max-w-6xl items-center justify-between gap-4">
          <Logo />
          {picked && (
            <Button variant="outline" className="px-4" onClick={() => setPicked(null)}>
              All games
            </Button>
          )}
        </div>
      </header>
      <main id="main" className="safe-x mx-auto max-w-6xl py-8 md:py-14">
        {picked ? (
          <GameShell key={picked} game={findGame(picked)!} signedIn={false} best={null} form={[]} offline />
        ) : (
          <>
            <h1 className="text-3xl font-semibold tracking-tight">{online ? "Offline games" : "You're offline"}</h1>
            <p className="mt-3 max-w-[60ch] leading-relaxed text-muted-foreground">
              You can still play all eight games here. These rounds aren&apos;t saved and don&apos;t count toward your streak.
            </p>
            {/* A plain load, because the page that couldn't be reached is still the one in the address bar. */}
            <Button className="mt-5" variant={online ? "primary" : "outline"} onClick={() => window.location.assign(window.location.pathname === "/offline" ? "/games" : window.location.href)}>
              {online ? "Go back online" : "Try to reconnect"}
            </Button>
            <ul className="mt-8 grid grid-cols-1 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2">
              {games.map((game) => (
                <li key={game.id} className="flex items-center justify-between gap-4 bg-surface p-4 sm:p-5">
                  <div>
                    <h2 className="font-medium">{game.name}</h2>
                    <p className="text-sm text-muted-foreground">
                      {game.skill}, {game.length}
                    </p>
                  </div>
                  <Button aria-label={`Play ${game.name}`} onClick={() => setPicked(game.id)}>
                    Play
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
    </>
  );
}
