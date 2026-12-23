import type { Metadata } from "next";
import { GameLibrary } from "@/components/library/game-library";
import { getPersonalBests } from "@/server/records";

export const metadata: Metadata = { title: "Games" };

export default async function GamesPage() {
  const bests = await getPersonalBests();
  return (
    <>
      <h1 className="mb-8 text-3xl font-semibold tracking-tight">Games</h1>
      <GameLibrary bests={bests} />
    </>
  );
}
