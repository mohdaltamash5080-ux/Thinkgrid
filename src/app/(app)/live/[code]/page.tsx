import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AccountsOff } from "@/components/layout/accounts-off";
import { Room } from "@/components/live/room";
import { SignInToPlay } from "@/components/live/sign-in-to-play";
import { features } from "@/config/site";
import { isCode } from "@/lib/live";
import { syncRoom } from "@/server/live";
import { getUserId } from "@/server/session";

export async function generateMetadata({ params }: PageProps<"/live/[code]">): Promise<Metadata> {
  return { title: `Room ${(await params).code.toUpperCase().slice(0, 6)}`, robots: { index: false } };
}

export default async function RoomPage({ params }: PageProps<"/live/[code]">) {
  if (!features.accounts) return <AccountsOff title="Live matches" />;
  const { code } = await params;
  if (!isCode(code)) {
    if (isCode(code.toUpperCase())) redirect(`/live/${code.toUpperCase()}`);
    notFound();
  }
  const userId = await getUserId();
  if (!userId) return <SignInToPlay code={code} />;
  // Reads the room without joining. Joining changes things, so it waits for the browser to ask.
  return <Room key={code} code={code} first={await syncRoom(userId, code)} />;
}
