import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AccountsOff } from "@/components/layout/accounts-off";
import { GameShell } from "@/components/play/game-shell";
import { RankingTable } from "@/components/rankings/ranking-table";
import { findGame } from "@/config/games";
import { features } from "@/config/site";
import { isCadence } from "@/lib/challenges";
import { timeUntil } from "@/lib/format";
import { getAttempts, getChallenge } from "@/server/challenges";
import { geminiEnabled } from "@/server/gemini";
import { getChallengeBoard } from "@/server/rankings";
import { getUserId } from "@/server/session";

const titles = { daily: "Daily challenge", weekly: "Weekly challenge" } as const;

export async function generateMetadata({ params }: PageProps<"/challenges/[cadence]">): Promise<Metadata> {
  const { cadence } = await params;
  return isCadence(cadence) ? { title: titles[cadence] } : {};
}

export default async function ChallengePage({ params }: PageProps<"/challenges/[cadence]">) {
  const { cadence } = await params;
  if (!isCadence(cadence)) notFound();
  const title = titles[cadence];
  if (!features.accounts) return <AccountsOff title={title} />;

  const challenge = await getChallenge(cadence);
  const [attempts, players, userId] = await Promise.all([
    getAttempts([challenge.id]),
    getChallengeBoard(challenge.id),
    getUserId(),
  ]);

  return (
    <GameShell
      key={challenge.id}
      game={findGame(challenge.gameId)!}
      signedIn={userId !== null}
      best={null}
      form={[]}
      canAskGemini={geminiEnabled()}
      challenge={{
        id: challenge.id,
        title,
        level: challenge.level,
        xp: challenge.xp,
        ends: timeUntil(challenge.endsAt, new Date()),
        attempt: attempts[challenge.id],
      }}
    >
      <section aria-labelledby="ranking-title" className="mt-16">
        <h2 id="ranking-title" className="mb-4 text-xl font-semibold">
          {cadence === "daily" ? "Today's ranking" : "This week's ranking"}
        </h2>
        <RankingTable players={players} caption={`${title} ranking`} empty="Nobody has scored yet." />
      </section>
    </GameShell>
  );
}
