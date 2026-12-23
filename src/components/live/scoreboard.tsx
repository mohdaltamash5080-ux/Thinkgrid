import type { MatchPlayer } from "@/lib/live";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

const columns: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4" };

const status = (p: MatchPlayer) =>
  p.result === "forfeit" ? "Out" : p.done ? "Finished" : !p.online ? "Reconnecting" : p.answered ? `${p.answered} done` : "Playing";

/** Every player's score as the match goes on, small enough to sit above any game. */
export function Scoreboard({ players }: { players: readonly MatchPlayer[] }) {
  const you = players.filter((p) => p.isYou);
  const ordered = [...you, ...players.filter((p) => !p.isYou)];
  return (
    <ol aria-label="Live scores" className={cn("mx-auto mb-4 grid max-w-2xl gap-px overflow-hidden rounded-tile border bg-border", columns[players.length])}>
      {ordered.map((p) => (
        <li key={p.username} className={cn("min-w-0 bg-surface px-3 py-2", p.isYou && "shadow-[inset_0_2px_var(--primary)]")}>
          <p className="truncate text-sm text-muted-foreground">{p.isYou ? "You" : p.name}</p>
          <p className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="text-lg leading-tight font-semibold tabular-nums">{formatNumber(p.score)}</span>
            <span className={cn("truncate text-xs text-muted-foreground", !p.online && !p.done && "text-danger")}>{status(p)}</span>
          </p>
        </li>
      ))}
    </ol>
  );
}
