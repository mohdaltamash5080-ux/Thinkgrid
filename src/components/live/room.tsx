"use client";

import { Check, Copy, Share2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LevelPicker } from "@/components/play/level-picker";
import { Review } from "@/components/play/review";
import { RoundRequestError } from "@/components/play/round-client";
import { Avatar } from "@/components/profile/avatar";
import { Button } from "@/components/ui/button";
import { findGame } from "@/config/games";
import { cn } from "@/lib/utils";
import { isRunning, type RoomReply, type RoomState } from "@/lib/live";
import { GamePicker } from "./game-picker";
import { LiveMatch, type PlayedRound } from "./live-match";
import { MatchResult } from "./match-result";
import { type RoomAction, useRoom } from "./use-room";

const never = () => () => {};

/** `first` holds the room if this player is already in it. Otherwise opening the page joins it. */
export function Room({ code, first }: { code: string; first: RoomReply }) {
  const router = useRouter();
  const { room, act, accept, serverNow, offline } = useRoom(code, first);
  const [state, setState] = useState<"joining" | "in" | "out">(first.room ? "in" : "joining");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [played, setPlayed] = useState<PlayedRound | null>(null);

  const attempt = async (body: RoomAction) => {
    setBusy(true);
    setError("");
    try {
      return await act(body);
    } catch (cause) {
      setError(cause instanceof RoundRequestError ? cause.message : "Something went wrong. Try again.");
      return null;
    } finally {
      setBusy(false);
    }
  };
  const join = async () => {
    setState("joining");
    setState((await attempt({ action: "join" })) ? "in" : "out");
  };
  const joined = useRef(false);
  useEffect(() => {
    if (first.room || joined.current) return;
    joined.current = true;
    act({ action: "join" }).then(
      (found) => setState(found ? "in" : "out"),
      (cause: unknown) => {
        setError(cause instanceof RoundRequestError ? cause.message : "Something went wrong. Try again.");
        setState("out");
      },
    );
  }, [act, first.room]);

  const leave = async () => {
    await attempt({ action: "leave" });
    router.push("/live");
    router.refresh();
  };

  if (state === "joining") {
    return (
      <p role="status" className="py-24 text-center text-lg text-muted-foreground">
        Joining room {code}
      </p>
    );
  }
  if (state === "out" || !room) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <h1 className="text-3xl font-semibold tracking-tight">{error ? "You're not in this room" : "You've left this room"}</h1>
        <p role={error ? "alert" : undefined} className="mt-3 leading-relaxed text-muted-foreground">
          {error || "You were away for a while, or joined another room. If it's still open, you can go back in."}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button disabled={busy} onClick={() => void join()}>
            Try to join again
          </Button>
          <Button variant="outline" asChild>
            <Link href="/live">Back to live matches</Link>
          </Button>
        </div>
      </div>
    );
  }

  const { match } = room;
  if (isRunning(match) && match.players.some((p) => p.isYou && p.result !== "forfeit")) {
    return <LiveMatch key={match.id} code={code} match={match} offline={offline} serverNow={serverNow} accept={accept} onPlayed={setPlayed} />;
  }

  const review = match && played?.matchId === match.id ? played : null;
  return (
    <>
      {match && !isRunning(match) && (
        <div className="mb-12 max-w-2xl">
          <MatchResult match={match} />
        </div>
      )}
      <WaitingRoom room={room} busy={busy} error={error} offline={offline} running={isRunning(match)} attempt={attempt} onLeave={() => void leave()} />
      {review?.result.review && <Review gameId={match!.gameId} puzzle={review.puzzle} review={review.result.review} />}
    </>
  );
}

interface WaitingRoomProps {
  room: RoomState;
  busy: boolean;
  error: string;
  offline: boolean;
  running: boolean;
  attempt(body: RoomAction): Promise<RoomState | null>;
  onLeave(): void;
}

function WaitingRoom({ room, busy, error, offline, running, attempt, onLeave }: WaitingRoomProps) {
  const { code, members, isHost, gameId, level, maxPlayers, isPublic, match } = room;
  const host = members.find((m) => m.isHost);
  const here = members.filter((m) => m.online).length;
  const Heading = match && !running ? "h2" : "h1";

  return (
    <div className="grid grid-cols-1 gap-x-16 gap-y-8 lg:grid-cols-[1fr_22rem]">
      <div>
        <Heading className="text-muted-foreground">{isPublic ? "Public room, rated" : "Private room, friendly"}</Heading>
        <p className="mt-1 text-5xl font-semibold tracking-[0.08em] tabular-nums" data-testid="room-code">
          {code}
        </p>
        <ShareRoom code={code} />

        <h2 className="mt-10 text-lg font-semibold">
          Players, {members.length} of {maxPlayers}
        </h2>
        <ul className="mt-3 divide-y border-y">
          {members.map((m) => (
            <li key={m.username} className="flex items-center gap-3 py-3">
              <Avatar avatarKey={m.avatar} />
              <div className="min-w-0 flex-1">
                <p className="font-medium wrap-anywhere">
                  {m.name}
                  {m.isYou && " (you)"}
                </p>
                <p className="text-sm wrap-anywhere text-muted-foreground">{m.username}</p>
              </div>
              <p className="text-sm text-muted-foreground">{m.isYou || m.online ? (m.isHost ? "Host" : "Ready") : "Away"}</p>
            </li>
          ))}
        </ul>
        {members.length < maxPlayers && <InvitePlayer attempt={attempt} />}
      </div>

      {/* On phones: the code first while there is someone to invite, then the Start button. */}
      <div className={cn("self-start rounded-xl border bg-surface p-5 lg:p-6", members.length > 1 && "max-lg:order-first")}>
        {isHost ? (
          <div className="space-y-5">
            <GamePicker game={gameId} onGame={(next) => void attempt({ action: "change", gameId: next, level })} />
            <LevelPicker compact level={level} onLevel={(next) => void attempt({ action: "change", gameId, level: next })} />
          </div>
        ) : (
          <>
            <h2 className="text-lg font-semibold">{findGame(gameId)!.name}</h2>
            <p className="mt-1 text-muted-foreground">
              Level {level}. {findGame(gameId)!.length}.
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="mt-4 rounded-control border border-danger p-3 text-[0.9375rem]">
            {error}
          </p>
        )}
        {isHost && (
          <Button className="mt-5 w-full" disabled={busy || here < 2 || running} onClick={() => void attempt({ action: "start" })}>
            {match && !running ? "Play again" : "Start the match"}
          </Button>
        )}
        <p role="status" className="mt-3 text-[0.9375rem] text-muted-foreground">
          {offline
            ? "Connection lost. Trying again."
            : running
              ? "A match is under way. You can play in the next one."
              : here < 2
                ? "Waiting for someone to join."
                : isHost
                  ? "Everyone here plays when you start."
                  : `Waiting for ${host?.name ?? "the host"} to start.`}
        </p>
        <Button variant="ghost" className="mt-2 -ml-5" disabled={busy} onClick={onLeave}>
          Leave the room
        </Button>
      </div>
    </div>
  );
}

function ShareRoom({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const canShare = useSyncExternalStore(never, () => "share" in navigator, () => false);
  const link = () => `${window.location.origin}/live/${code}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No permission to copy. The code is on screen in any case.
    }
  };
  // Closing the share sheet counts as an error, and needs no message.
  const share = () => void navigator.share({ title: "ThinkGrid", text: `Play me on ThinkGrid. Room ${code}.`, url: link() }).catch(() => {});

  return (
    <div className="mt-4 flex flex-wrap gap-3">
      {canShare && (
        <Button onClick={share}>
          <Share2 aria-hidden /> Share
        </Button>
      )}
      <Button variant="outline" onClick={() => void copy()}>
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Link copied" : "Copy the link"}
      </Button>
    </div>
  );
}

function InvitePlayer({ attempt }: { attempt(body: RoomAction): Promise<RoomState | null> }) {
  const [username, setUsername] = useState("");
  const [sent, setSent] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const name = username.trim();
    if (name.length < 3) return;
    if (!(await attempt({ action: "invite", username: name }))) return setSent("");
    setSent(`If there's a player called ${name}, the invitation is on their Live page.`);
    setUsername("");
  };
  return (
    <form onSubmit={(event) => void submit(event)} className="mt-6">
      <label htmlFor="invite" className="text-[0.9375rem] font-medium">
        Invite a player by username
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="invite"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          maxLength={20}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          className="h-11 min-w-0 flex-1 rounded-control border border-muted-foreground/50 bg-surface px-3"
        />
        <Button type="submit" variant="outline">
          Invite
        </Button>
      </div>
      <p role="status" className="mt-2 text-[0.9375rem] text-muted-foreground empty:hidden">
        {sent}
      </p>
    </form>
  );
}
