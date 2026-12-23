import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GameShell } from "@/components/play/game-shell";
import { findGame } from "@/config/games";
import { geminiEnabled } from "@/server/gemini";
import { getGameRecord } from "@/server/records";

export async function generateMetadata({ params }: PageProps<"/play/[game]">): Promise<Metadata> {
  const game = findGame((await params).game);
  return game ? { title: game.name, description: game.description } : {};
}

export default async function PlayPage({ params }: PageProps<"/play/[game]">) {
  const game = findGame((await params).game);
  if (!game) notFound();
  const { signedIn, best, form } = await getGameRecord(game.id);
  return <GameShell key={game.id} game={game} signedIn={signedIn} best={best} form={form} canAskGemini={geminiEnabled()} />;
}
