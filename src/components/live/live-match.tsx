"use client";

import { type CSSProperties, useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { gameScreens } from "@/components/play/game-screens";
import { post, RoundRequestError } from "@/components/play/round-client";
import { Button } from "@/components/ui/button";
import { findGame } from "@/config/games";
import type { MatchState, RoomReply } from "@/lib/live";
import type { RoundResult } from "@/lib/round-api";
import { Scoreboard } from "./scoreboard";

/** Ask for the puzzle this long before the start. */
const LEAD_MS = 1000;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface PlayedRound {
  matchId: string;
  puzzle: unknown;
  result: RoundResult;
}

interface LiveMatchProps {
  code: string;
  match: MatchState;
  offline: boolean;
  serverNow(): number;
  accept(reply: RoomReply, sentAt: number): void;
  onPlayed(round: PlayedRound): void;
}

/** One player's side of a match, from the countdown until their round is in. */
export function LiveMatch({ code, match, offline, serverNow, accept, onPlayed }: LiveMatchProps) {
  const you = match.players.find((p) => p.isYou);
  // Answers already locked in when this appears mean the page was reloaded part-way.
  const [returned] = useState(() => (you?.answered ?? 0) > 0 && !you?.done);
  const [stage, setStage] = useState<"countdown" | "playing" | "sending" | "sent">(() => (you?.done || you?.result ? "sent" : returned ? "sending" : "countdown"));
  const [left, setLeft] = useState<number | null>(null);
  const [puzzle, setPuzzle] = useState<{ puzzle: unknown } | null>(null);
  const [problem, setProblem] = useState("");
  const game = findGame(match.gameId)!;
  const Screen = gameScreens[match.gameId];

  /** Keeps trying through a bad connection, for as long as the server would still take it. */
  const persist = useCallback(
    async <T,>(work: () => Promise<T>): Promise<T | null> => {
      for (;;) {
        try {
          return await work();
        } catch (error) {
          const code = error instanceof RoundRequestError ? error.code : null;
          const again = code === "unavailable" || code === "not_ready";
          if (!again) {
            // "closed" means the match has ended, which the room shows for itself.
            if (code !== "closed") setProblem(error instanceof Error ? error.message : "Something went wrong.");
            return null;
          }
          if (serverNow() > match.endsAt + 20_000) return null;
          await pause(code === "not_ready" ? 250 : 1500);
        }
      }
    },
    [match.endsAt, serverNow],
  );

  /** Without moves, the answers already locked in are what counts. */
  const send = async (moves?: unknown) => {
    const result = await persist(() => post<RoundResult>(`/api/matches/${match.id}`, { action: "finish", code, ...(moves !== undefined && { moves }) }));
    if (result && puzzle) onPlayed({ matchId: match.id, puzzle: puzzle.puzzle, result });
    setStage("sent");
  };
  const sendLocked = useEffectEvent(() => void send());

  useEffect(() => {
    if (!returned) return;
    const timer = setTimeout(sendLocked);
    return () => clearTimeout(timer);
  }, [returned]);

  useEffect(() => {
    if (stage !== "countdown") return;
    window.scrollTo({ top: 0, behavior: "instant" });
    let asked = false;
    let stopped = false;
    const timer = setInterval(() => {
      const wait = match.startsAt - serverNow();
      setLeft(Math.max(0, Math.ceil(wait / 1000)));
      if (wait > LEAD_MS || asked) return;
      asked = true;
      void persist(() => post<{ puzzle: unknown }>(`/api/matches/${match.id}`, { action: "puzzle" })).then(async (dealt) => {
        if (!dealt) return stopped || setStage("sent");
        // Everyone sees it at the same moment, however quick their connection.
        await pause(Math.max(0, match.startsAt - serverNow()));
        if (stopped) return;
        setPuzzle(dealt);
        setStage("playing");
      });
    }, 100);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [stage, match.id, match.startsAt, serverNow, persist]);

  // One report at a time. If answers come faster than replies, only the newest is sent.
  const queue = useRef<{ busy: boolean; next: unknown }>({ busy: false, next: null });
  const report = async (moves: unknown) => {
    queue.current.next = moves;
    if (queue.current.busy) return;
    queue.current.busy = true;
    while (queue.current.next) {
      const sending = queue.current.next;
      queue.current.next = null;
      const sentAt = Date.now();
      try {
        accept(await post<RoomReply>(`/api/matches/${match.id}`, { action: "progress", code, moves: sending }), sentAt);
      } catch {
        // The next report, or the finished round, carries these answers too.
      }
    }
    queue.current.busy = false;
  };

  const finish = (moves: unknown) => {
    setStage("sending");
    void send(moves);
  };
  const stopHere = async () => {
    setStage("sending");
    // Lets the answer just given arrive first.
    while (queue.current.busy) await pause(50);
    await send();
  };

  if (stage === "countdown") {
    return (
      <div data-playing className="flex min-h-[70dvh] flex-col items-center justify-center text-center">
        <h1 className="text-lg text-muted-foreground">
          {game.name}, level {match.level}
        </h1>
        <p aria-live="assertive" className="mt-3 text-7xl font-semibold tabular-nums">
          {left === null ? "" : left || "Go"}
        </p>
        <ul className="mt-8 max-w-[44ch] space-y-1.5 text-muted-foreground">
          {game.howTo.slice(0, 2).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
    );
  }

  if (stage === "playing" && puzzle) {
    return (
      <div data-playing style={{ "--scoreboard": "5rem" } as CSSProperties}>
        <h1 className="sr-only">{game.name} match</h1>
        <Scoreboard players={match.players} />
        {offline && (
          <p role="status" className="mb-3 text-center text-sm text-danger">
            Connection lost. Keep playing: your answers are sent as soon as it&apos;s back.
          </p>
        )}
        <Screen puzzle={puzzle.puzzle} onFinish={finish} onProgress={(moves) => void report(moves)} />
        <div className="mt-3 text-center md:mt-10">
          <Button variant="ghost" onClick={() => void stopHere()}>
            Stop here and keep my score
          </Button>
        </div>
      </div>
    );
  }

  const waiting = match.players.filter((p) => !p.isYou && !p.done && !p.result).map((p) => p.name);
  return (
    <div className="mx-auto max-w-2xl py-6">
      <Scoreboard players={match.players} />
      <h1 className="mt-10 text-2xl font-semibold tracking-tight">{stage === "sending" ? "Sending your round" : "Your round is in"}</h1>
      <p role="status" className="mt-2 leading-relaxed text-muted-foreground">
        {returned && "You left the page during the match, so the answers you had already given count. "}
        {waiting.length > 0 ? `Waiting for ${waiting.join(" and ")}.` : "Working out the result."}
      </p>
      {problem && (
        <p role="alert" className="mt-4 rounded-control border border-danger p-3 text-[0.9375rem]">
          {problem}
        </p>
      )}
    </div>
  );
}
