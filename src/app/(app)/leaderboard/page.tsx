import type { Metadata } from "next";
import Link from "next/link";
import { AccountsOff } from "@/components/layout/accounts-off";
import { RankingTable } from "@/components/rankings/ranking-table";
import { ChipLinks } from "@/components/ui/chip-links";
import { findGame, games } from "@/config/games";
import { features } from "@/config/site";
import { getLadder, getLeaderboard } from "@/server/rankings";
import { getUserId } from "@/server/session";

export const metadata: Metadata = { title: "Leaderboard" };

export default async function LeaderboardPage({ searchParams }: PageProps<"/leaderboard">) {
  if (!features.accounts) return <AccountsOff title="Leaderboard" />;
  const params = await searchParams;
  const game = typeof params.game === "string" ? (findGame(params.game) ?? null) : null;
  const period = params.period === "all" || params.period === "rating" ? params.period : "week";
  const [players, userId] = await Promise.all([period === "rating" ? getLadder(game?.id ?? null) : getLeaderboard(game?.id ?? null, period), getUserId()]);
  const you = players.find((player) => player.isYou);

  const href = (gameId: string | undefined, when: string) => `/leaderboard?${new URLSearchParams({ ...(gameId && { game: gameId }), period: when })}`;
  const when = { week: "this week", all: "of all time", rating: "match rating" }[period];

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Leaderboard</h1>
      <p className="mt-3 max-w-[64ch] leading-relaxed text-muted-foreground">
        {period === "rating" ? (
          <>
            {game ? `Ratings from rated ${game.name} matches.` : "Each player's highest rating from rated live matches."} Everyone starts at 1,200, and
            beating a stronger player moves you further.
          </>
        ) : (
          <>
        {game
          ? `Each player's best ${game.name} score ${when}, out of 1,000.`
          : `Each player's best score in every game ${when}, added up, out of 8,000.`}{" "}
        Only your best round counts, so playing more never beats playing better. Weeks start on Monday at midnight UTC.
          </>
        )}
      </p>

      <div className="mt-8 space-y-3">
        <ChipLinks
          label="Period"
          items={[
            { label: "This week", href: href(game?.id, "week"), current: period === "week" },
            { label: "All time", href: href(game?.id, "all"), current: period === "all" },
            { label: "Match rating", href: href(game?.id, "rating"), current: period === "rating" },
          ]}
        />
        <ChipLinks
          label="Game"
          items={[
            { label: "All games", href: href(undefined, period), current: !game },
            ...games.map(({ id, name }) => ({ label: name, href: href(id, period), current: game?.id === id })),
          ]}
        />
      </div>

      <p className="mt-8 mb-4 font-medium">
        {you
          ? `You're in place ${you.place.toLocaleString("en")}.`
          : userId
            ? period === "rating" ? "You haven't played a rated match here yet." : "You don't have a score here yet."
            : (
                <>
                  <Link href="/sign-in" className="underline underline-offset-4 hover:text-primary-text">
                    Sign in
                  </Link>{" "}
                  to take a place.
                </>
              )}
      </p>
      <RankingTable
        players={players}
        caption={`${game?.name ?? "All games"}, ${when}`}
        empty={period === "rating" ? "Nobody has played a rated match here yet." : `Nobody has a score here ${period === "week" ? "yet this week" : "yet"}. The first one takes the top.`}
      />
    </>
  );
}
