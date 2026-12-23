"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { LevelPicker } from "@/components/play/level-picker";
import { post, RoundRequestError } from "@/components/play/round-client";
import { Button } from "@/components/ui/button";
import type { LiveGameId } from "@/games/partial";
import { isCode, readCode } from "@/lib/live";
import { GamePicker } from "./game-picker";

export function JoinByCode() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const code = readCode(text);
    if (isCode(code)) router.push(`/live/${code}`);
    else setError("A room code is six letters and numbers, such as K7M4QX.");
  };
  return (
    <form onSubmit={submit}>
      <label htmlFor="code" className="text-lg font-semibold">
        Join with a code
      </label>
      <div className="mt-3 flex gap-2">
        <input
          id="code"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError("");
          }}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "code-note" : undefined}
          className="h-12 min-w-0 flex-1 rounded-control border border-muted-foreground/50 bg-surface px-3 text-lg tracking-widest uppercase aria-invalid:border-danger"
        />
        <Button type="submit" className="h-12">
          Join
        </Button>
      </div>
      {error && (
        <p id="code-note" role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

interface ChipsProps<T> {
  name: string;
  legend: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange(value: T): void;
}

function Chips<T extends string | number | boolean>({ name, legend, options, value, onChange }: ChipsProps<T>) {
  return (
    <fieldset>
      <legend className="text-[0.9375rem] font-medium">{legend}</legend>
      <div className="mt-2 flex gap-2">
        {options.map((option) => (
          <label
            key={option.label}
            className="flex h-12 flex-1 cursor-pointer items-center justify-center rounded-tile bg-tile px-2 text-center text-[0.9375rem] font-medium hover:bg-tile-hover has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
          >
            <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} className="sr-only" />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function CreateRoom() {
  const router = useRouter();
  const [gameId, setGameId] = useState<LiveGameId>("stroop");
  const [level, setLevel] = useState(3);
  const [isPublic, setIsPublic] = useState(false);
  const [maxPlayers, setMaxPlayers] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const { code } = await post<{ code: string }>("/api/live", { gameId, level, isPublic, maxPlayers });
      router.push(`/live/${code}`);
    } catch (cause) {
      setError(cause instanceof RoundRequestError ? cause.message : "The room couldn't be made. Try again.");
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="create-title" className="rounded-xl border bg-surface p-5 lg:p-6">
      <h2 id="create-title" className="text-lg font-semibold">
        Open a room
      </h2>
      <div className="mt-4 space-y-5">
        <GamePicker game={gameId} onGame={setGameId} />
        <LevelPicker compact level={level} onLevel={setLevel} />
        <Chips<number> name="players" legend="Players" options={[2, 3, 4].map((n) => ({ value: n, label: String(n) }))} value={maxPlayers} onChange={setMaxPlayers} />
        <div>
          <Chips<boolean>
            name="access"
            legend="Who can join"
            options={[
              { value: false, label: "Private" },
              { value: true, label: "Public" },
            ]}
            value={isPublic}
            onChange={setIsPublic}
          />
          <p className="mt-2 text-sm text-muted-foreground">
            {isPublic ? "Anyone can find it, and results change ratings." : "Only people with the code. Friendly, so ratings stay as they are."}
          </p>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-4 rounded-control border border-danger p-3 text-[0.9375rem]">
          {error}
        </p>
      )}
      <Button className="mt-6 w-full" disabled={busy} onClick={() => void create()}>
        {busy ? "Opening the room" : "Open the room"}
      </Button>
    </section>
  );
}

export function DeclineInvitation({ code }: { code: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="ghost"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void post(`/api/live/${code}`, { action: "decline" }).then(() => router.refresh(), () => setBusy(false));
      }}
    >
      Decline
    </Button>
  );
}

/** Brings in new invitations and open rooms while someone is looking. */
export function KeepFresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === "visible" && router.refresh(), 10_000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
