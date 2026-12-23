import { Avatar } from "@/components/profile/avatar";
import { findGame } from "@/config/games";
import { formatNumber } from "@/lib/format";
import type { MatchPlayer, MatchState } from "@/lib/live";
import { cn } from "@/lib/utils";

function headline(match: MatchState, you: MatchPlayer | undefined) {
  if (match.status === "abandoned") return "Nobody finished that match";
  if (you?.result === "win") return "You won";
  if (you?.result === "draw") return "A draw";
  if (you?.result === "forfeit") return "You didn't finish";
  const winner = match.players.find((p) => p.result === "win");
  return winner ? `${winner.name} won` : "Match over";
}

const signed = (change: number) => (change > 0 ? `+${change}` : change < 0 ? `−${-change}` : "no change");

export function MatchResult({ match }: { match: MatchState }) {
  const ordered = [...match.players].sort((a, b) => Number(a.result === "forfeit") - Number(b.result === "forfeit") || b.score - a.score);
  return (
    <section aria-labelledby="result-title">
      <h2 id="result-title" className="text-3xl font-semibold tracking-tight" data-testid="outcome">
        {headline(match, match.players.find((p) => p.isYou))}
      </h2>
      <p className="mt-2 text-muted-foreground">
        {findGame(match.gameId)!.name}, level {match.level}. {match.isRated ? "A rated match." : "A friendly match, so ratings don't change."}
      </p>
      <ol className="mt-6 divide-y rounded-xl border bg-surface">
        {ordered.map((p) => (
          <li key={p.username} className={cn("flex items-center gap-3 p-4", p.isYou && "shadow-[inset_3px_0_var(--primary)]")}>
            <Avatar avatarKey={p.avatar} />
            <div className="min-w-0 flex-1">
              <p className="font-medium wrap-anywhere">
                {p.name}
                {p.isYou && " (you)"}
              </p>
              {p.ratingBefore !== null && p.ratingAfter !== null && (
                <p className="text-sm text-muted-foreground tabular-nums">
                  Rating {formatNumber(p.ratingAfter)}, {signed(p.ratingAfter - p.ratingBefore)}
                </p>
              )}
            </div>
            <p className={cn("text-xl font-semibold tabular-nums", p.result === "forfeit" && "text-base font-normal text-muted-foreground")}>
              {p.result === "forfeit" ? "Didn't finish" : formatNumber(p.score)}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
