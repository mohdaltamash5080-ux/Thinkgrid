"use client";

import Link from "next/link";
import { GameSpecimen } from "@/components/games/game-specimen";
import { Button } from "@/components/ui/button";
import { type GameInfo, playPath } from "@/config/games";
import { formatNumber } from "@/lib/format";

export interface ChallengeView {
  id: string;
  title: string;
  level: number;
  xp: number;
  /** Such as "in 5 hours". */
  ends: string;
  /** A score, null for a try that was never finished, or undefined for no try yet. */
  attempt: number | null | undefined;
}

interface ChallengeReadyProps {
  game: GameInfo;
  challenge: ChallengeView;
  signedIn: boolean;
  busy: boolean;
  error?: string;
  onStart(): void;
}

export function ChallengeReady({ game, challenge, signedIn, busy, error, onStart }: ChallengeReadyProps) {
  const { title, level, xp, ends, attempt } = challenge;
  return (
    <div className="grid grid-cols-1 gap-x-20 gap-y-8 lg:grid-cols-[1fr_22rem] lg:grid-rows-[auto_1fr]">
      <div>
        <GameSpecimen id={game.id} className="max-lg:hidden" />
        <h1 className="text-3xl font-semibold tracking-tight lg:mt-4">{title}</h1>
        <p className="mt-3 text-lg text-muted-foreground">
          {game.name}, level {level}. Ends {ends}.
        </p>
      </div>
      <div className="max-lg:order-last">
        <h2 className="mb-3 text-lg font-semibold">How to play</h2>
        <ul className="max-w-[60ch] list-disc space-y-2 pl-5 leading-relaxed marker:text-signal">
          {game.howTo.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      <div className="self-start rounded-xl border bg-surface p-5 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:p-6">
        {attempt === undefined ? (
          <>
            <h2 className="text-lg font-semibold">One try each</h2>
            <p className="mt-2 leading-relaxed text-muted-foreground">
              Everyone gets the same puzzle. Your try is used the moment you start, even if you leave or lose your
              connection. Scoring anything earns {xp} extra XP.
            </p>
            {error && (
              <p role="alert" className="mt-4 rounded-control border border-danger p-3 text-[0.9375rem]">
                {error}
              </p>
            )}
            {signedIn ? (
              <Button className="mt-6 w-full" disabled={busy} onClick={onStart}>
                {busy ? "Setting up" : "Use my try"}
              </Button>
            ) : (
              <Button asChild className="mt-6 w-full">
                <Link href="/sign-in">Sign in to play</Link>
              </Button>
            )}
          </>
        ) : (
          <>
            <h2 className="text-lg font-semibold">{attempt === null ? "Your try is used" : `You scored ${formatNumber(attempt)}`}</h2>
            <p className="mt-2 leading-relaxed text-muted-foreground">
              {attempt === null
                ? "It was started but never finished, so there's no score."
                : attempt > 0
                  ? `Your ${xp} extra XP is in.`
                  : "A round has to score to earn the extra XP."}{" "}
              A new challenge starts {ends}.
            </p>
          </>
        )}
        <Button variant="outline" asChild className="mt-3 w-full">
          <Link href={playPath(game.id)}>Practise {game.name}</Link>
        </Button>
      </div>
    </div>
  );
}
