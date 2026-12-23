"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { ChallengeReady, type ChallengeView } from "@/components/challenges/challenge-ready";
import { GameSpecimen } from "@/components/games/game-specimen";
import { Button } from "@/components/ui/button";
import { type GameInfo, playPath } from "@/config/games";
import { features } from "@/config/site";
import { MAX_DIFFICULTY } from "@/games/core/engine";
import { type FormRound, suggestLevel, type Suggestion } from "@/lib/adaptive";
import { achievements } from "@/lib/achievements";
import { formatClock, formatNumber, formatPercent } from "@/lib/format";
import type { RoundResult } from "@/lib/round-api";
import { gameScreens } from "./game-screens";
import { Review } from "./review";
import { beginChallenge, beginRound, type Round, RoundRequestError } from "./round-client";

type Stage =
  | { name: "ready"; error?: string }
  | { name: "starting" }
  | { name: "countdown"; round: Round }
  | { name: "playing"; round: Round }
  | { name: "saving"; round: Round }
  | { name: "unsaved"; round: Round; moves: unknown; error: string; canRetry: boolean }
  | { name: "result"; round: Round; result: RoundResult };

interface GameShellProps {
  game: GameInfo;
  signedIn: boolean;
  best: number | null;
  /** Recent rounds of this game, newest first. */
  form: readonly FormRound[];
  /** Whether a second explanation can be asked for. */
  canAskGemini?: boolean;
  /** Set when this is the one try at a challenge, not practice. */
  challenge?: ChallengeView;
  /** Shown under the start and result screens. */
  children?: ReactNode;
}

export function GameShell({ game, signedIn, best: savedBest, form: savedForm, canAskGemini = false, challenge, children }: GameShellProps) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>({ name: "ready" });
  // Guests build this up as they play. Nothing is stored for them.
  const [form, setForm] = useState(savedForm);
  const suggestion = suggestLevel(form);
  const [level, setLevel] = useState(challenge?.level ?? suggestion.level);
  const [best, setBest] = useState(savedBest);
  const top = useRef<HTMLDivElement>(null);
  const Screen = gameScreens[game.id];

  // Move focus with the screen, so keyboard and screen reader users are not left on a button that has gone.
  useEffect(() => {
    if (stage.name === "result" || stage.name === "unsaved") {
      top.current?.focus();
      window.scrollTo({ top: 0 });
    }
  }, [stage.name]);

  const start = async (at: number) => {
    setLevel(at);
    setStage({ name: "starting" });
    try {
      const round = await (challenge ? beginChallenge(challenge.id) : beginRound(game.id, at, signedIn));
      setStage(game.countdown ? { name: "countdown", round } : { name: "playing", round });
    } catch (error) {
      setStage({ name: "ready", error: error instanceof RoundRequestError ? error.message : "The game didn't load. Try again." });
    }
  };

  const finish = async (round: Round, moves: unknown) => {
    setStage({ name: "saving", round });
    try {
      const result = await round.finish(moves);
      if (result.saved) setBest(Math.max(result.score, result.saved.previousBest ?? 0));
      if (!challenge) setForm([{ level, score: result.score, accuracy: result.accuracy }, ...form].slice(0, 10));
      setStage({ name: "result", round, result });
      // Brings the ranking below up to date. This component keeps its own state.
      if (challenge) router.refresh();
    } catch (error) {
      const known = error instanceof RoundRequestError ? error : null;
      setStage({
        name: "unsaved",
        round,
        moves,
        error: known?.message ?? "The result couldn't be worked out.",
        canRetry: known?.code === "unavailable" || known?.code === "signed_out",
      });
    }
  };

  const quit = () => {
    setStage({ name: "ready" });
    if (challenge) router.refresh();
  };

  switch (stage.name) {
    case "ready":
    case "starting": {
      const shared = {
        busy: stage.name === "starting",
        error: stage.name === "ready" ? stage.error : undefined,
        onStart: () => void start(level),
      };
      if (challenge) {
        return (
          <>
            <ChallengeReady game={game} challenge={challenge} signedIn={signedIn} {...shared} />
            {children}
          </>
        );
      }
      return (
        <Ready
          game={game}
          best={best}
          level={level}
          suggestion={suggestion}
          onLevel={setLevel}
          {...shared}
        />
      );
    }

    case "countdown":
      return <Countdown onDone={() => setStage({ name: "playing", round: stage.round })} />;

    case "playing":
      return (
        <>
          <h1 className="sr-only">{game.name}</h1>
          <Screen puzzle={stage.round.puzzle} onFinish={(moves) => void finish(stage.round, moves)} />
          <div className="mt-12 text-center">
            <Button variant="ghost" onClick={quit}>
              {challenge ? "Give up this try" : "Quit without scoring"}
            </Button>
          </div>
        </>
      );

    case "saving":
      return (
        <p role="status" className="py-24 text-center text-lg text-muted-foreground">
          Checking your round
        </p>
      );

    case "unsaved":
      return (
        <div ref={top} tabIndex={-1} className="mx-auto max-w-lg py-12 outline-none">
          <h1 className="text-3xl font-semibold tracking-tight">This round isn&apos;t saved</h1>
          <p role="alert" className="mt-3 leading-relaxed text-muted-foreground">
            {stage.error} {stage.canRetry && "Your moves are still here, so keep this page open."}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {stage.canRetry && <Button onClick={() => void finish(stage.round, stage.moves)}>Save again</Button>}
            <Button variant="outline" onClick={() => setStage({ name: "ready" })}>
              Back to {game.name}
            </Button>
          </div>
        </div>
      );

    case "result":
      return (
        <div ref={top} tabIndex={-1} className="outline-none">
          <Result game={game} level={level} result={stage.result} signedIn={signedIn} challenge={challenge} suggestion={suggestion} onPlay={start} onChangeLevel={() => {
            setLevel(suggestion.level);
            setStage({ name: "ready" });
          }} />
          {stage.result.review && <Review gameId={game.id} puzzle={stage.round.puzzle} review={stage.result.review} explain={signedIn && canAskGemini ? stage.round.explain : undefined} />}
          {children}
        </div>
      );
  }
}

interface ReadyProps {
  game: GameInfo;
  best: number | null;
  level: number;
  suggestion: Suggestion;
  busy: boolean;
  error?: string;
  onLevel(level: number): void;
  onStart(): void;
}

function Ready({ game, best, level, suggestion, busy, error, onLevel, onStart }: ReadyProps) {
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_22rem] lg:gap-20">
      <div>
        <GameSpecimen id={game.id} />
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">{game.name}</h1>
        <p className="mt-3 max-w-[56ch] text-lg leading-relaxed text-muted-foreground">{game.description}</p>
        <h2 className="mt-10 text-lg font-semibold">How to play</h2>
        <ul className="mt-3 max-w-[60ch] list-disc space-y-2 pl-5 leading-relaxed marker:text-signal">
          {game.howTo.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      <div className="self-start rounded-xl border bg-surface p-6">
        <fieldset>
          <legend className="text-lg font-semibold">Level</legend>
          <div className="mt-4 grid grid-cols-4 gap-2">
            {Array.from({ length: MAX_DIFFICULTY }, (_, i) => i + 1).map((n) => (
              <label
                key={n}
                className="flex aspect-square cursor-pointer items-center justify-center rounded-tile bg-tile text-lg font-medium tabular-nums hover:bg-tile-hover has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
              >
                <input type="radio" name="level" value={n} checked={n === level} onChange={() => onLevel(n)} className="sr-only" />
                {n}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="mt-4 text-[0.9375rem] text-muted-foreground">
          {game.levels} A perfect round here scores {formatNumber(200 + 100 * level)}.
        </p>
        <p className="mt-3 text-[0.9375rem]">
          <span className="font-medium">Suggested: level {suggestion.level}.</span> {suggestion.reason}
        </p>
        {error && (
          <p role="alert" className="mt-4 rounded-control border border-danger p-3 text-[0.9375rem]">
            {error}
          </p>
        )}
        <Button className="mt-6 w-full" disabled={busy} onClick={onStart}>
          {busy ? "Setting up" : `Start level ${level}`}
        </Button>
        <dl className="mt-6 flex justify-between text-[0.9375rem]">
          <div>
            <dt className="text-muted-foreground">Your best</dt>
            <dd className="mt-0.5 font-medium tabular-nums">{best === null ? "None yet" : formatNumber(best)}</dd>
          </div>
          <div className="text-right">
            <dt className="text-muted-foreground">Takes about</dt>
            <dd className="mt-0.5 font-medium">{game.length}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function Countdown({ onDone }: { onDone(): void }) {
  const [left, setLeft] = useState(3);
  const done = useEffectEvent(onDone);
  useEffect(() => {
    if (left === 0) return done();
    const timer = setTimeout(() => setLeft(left - 1), 700);
    return () => clearTimeout(timer);
  }, [left]);
  return (
    <div className="flex min-h-96 flex-col items-center justify-center">
      <p className="text-muted-foreground">Get ready</p>
      <p aria-live="assertive" className="mt-2 text-6xl font-semibold tabular-nums">
        {left || "Go"}
      </p>
    </div>
  );
}

interface ResultProps {
  game: GameInfo;
  level: number;
  result: RoundResult;
  signedIn: boolean;
  challenge?: ChallengeView;
  suggestion: Suggestion;
  onPlay(level: number): void;
  onChangeLevel(): void;
}

function Result({ game, level, result, signedIn, challenge, suggestion, onPlay, onChangeLevel }: ResultProps) {
  const { score, accuracy, durationMs, medianReactionMs, saved } = result;
  const possible = 200 + 100 * level;
  const newBest = saved && score > 0 && score > (saved.previousBest ?? 0);

  const stats = [
    { label: "Accuracy", value: formatPercent(accuracy) },
    medianReactionMs === undefined
      ? { label: "Time", value: formatClock(durationMs) }
      : { label: "Typical reaction", value: `${medianReactionMs} ms` },
    ...(saved
      ? [
          { label: "XP earned", value: `+${saved.xpGained}` },
          { label: "Streak", value: `${saved.streak} ${saved.streak === 1 ? "day" : "days"}` },
        ]
      : []),
  ];

  return (
    <>
      <h1 className="text-lg text-muted-foreground">
        {challenge ? `${challenge.title}: ` : ""}
        {game.name}, level {level}
      </h1>
      <p className="mt-2 text-6xl font-semibold tracking-tight tabular-nums" data-testid="score">
        {formatNumber(score)}
      </p>
      <p className="mt-2 text-muted-foreground">
        out of {formatNumber(possible)} on this level.{" "}
        {newBest && <span className="font-medium text-foreground">{saved.previousBest === null ? "Your first score." : `A new best, up from ${formatNumber(saved.previousBest)}.`}</span>}
        {saved && !newBest && saved.previousBest !== null && `Your best is ${formatNumber(saved.previousBest)}.`}
      </p>
      <div aria-hidden className="mt-5 h-2 max-w-md overflow-hidden rounded-full bg-tile">
        <div className="h-full bg-primary" style={{ width: `${(score / possible) * 100}%` }} />
      </div>

      <dl className="mt-8 flex flex-wrap gap-x-12 gap-y-5">
        {stats.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-xl font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      {saved && saved.unlocked.length > 0 && <Unlocked ids={saved.unlocked} />}

      {challenge ? (
        <div className="mt-10 flex flex-wrap gap-3">
          <Button asChild>
            <Link href={playPath(game.id)}>Practise {game.name}</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/dashboard">Go to your dashboard</Link>
          </Button>
        </div>
      ) : (
        <div className="mt-10">
          <p className="max-w-[56ch] text-muted-foreground">{suggestion.reason}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button onClick={() => onPlay(suggestion.level)}>
              {suggestion.level === level ? "Play again" : `Play level ${suggestion.level}`}
            </Button>
            <Button variant="outline" onClick={onChangeLevel}>
              Change level
            </Button>
            <Button variant="ghost" asChild>
              <Link href="/games">All games</Link>
            </Button>
          </div>
        </div>
      )}
      {!signedIn && features.accounts && (
        <p className="mt-8 max-w-[56ch] text-muted-foreground">
          This score isn&apos;t saved.{" "}
          <Link href="/sign-up" className="font-medium text-foreground underline underline-offset-4 hover:text-primary-text">
            Create an account
          </Link>{" "}
          to keep your scores, streak and level from the next round on.
        </p>
      )}
    </>
  );
}

function Unlocked({ ids }: { ids: readonly string[] }) {
  const list = achievements.filter(({ id }) => ids.includes(id));
  return (
    <section aria-labelledby="unlocked-title" className="mt-10 max-w-md rounded-xl border bg-surface p-6">
      <h2 id="unlocked-title" className="font-semibold">
        {list.length === 1 ? "Achievement unlocked" : `${list.length} achievements unlocked`}
      </h2>
      <ul className="mt-3 space-y-3">
        {list.map(({ id, name, description, xp }) => (
          <li key={id} className="flex items-baseline justify-between gap-4">
            <span>
              <span className="font-medium">{name}.</span> <span className="text-muted-foreground">{description}</span>
            </span>
            <span className="shrink-0 tabular-nums">+{xp} XP</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
