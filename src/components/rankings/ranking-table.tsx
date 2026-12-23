import { Avatar } from "@/components/profile/avatar";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { RankedPlayer } from "@/server/rankings";

export function RankingTable({ players, caption, empty }: { players: readonly RankedPlayer[]; caption: string; empty: string }) {
  if (players.length === 0) return <p className="rounded-xl border p-8 text-muted-foreground">{empty}</p>;
  return (
    <table className="w-full border-collapse">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b text-left text-sm text-muted-foreground">
          <th scope="col" className="w-16 py-3 pl-3 font-normal sm:w-20">
            Place
          </th>
          <th scope="col" className="py-3 font-normal">
            Player
          </th>
          <th scope="col" className="py-3 pr-3 text-right font-normal">
            Score
          </th>
        </tr>
      </thead>
      <tbody>
        {players.map((player) => (
          <tr key={player.username} aria-current={player.isYou ? "true" : undefined} className={cn("border-b", player.isYou && "bg-surface")}>
            <td className={cn("py-3 pl-3 tabular-nums", player.isYou && "shadow-[inset_3px_0_var(--primary)]")}>{formatNumber(player.place)}</td>
            <td className="py-3">
              <span className="flex items-center gap-3">
                <Avatar avatarKey={player.avatarKey} />
                <span className="min-w-0">
                  <span className="block font-medium wrap-anywhere">
                    {player.displayName}
                    {player.isYou && " (you)"}
                  </span>
                  <span className="block text-sm wrap-anywhere text-muted-foreground">{player.username}</span>
                </span>
              </span>
            </td>
            <td className="py-3 pr-3 text-right text-lg font-medium tabular-nums">{formatNumber(player.points)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
