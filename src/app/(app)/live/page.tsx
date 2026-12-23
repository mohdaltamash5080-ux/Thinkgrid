import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AccountsOff } from "@/components/layout/accounts-off";
import { CreateRoom, DeclineInvitation, JoinByCode, KeepFresh } from "@/components/live/lobby-forms";
import { SignInToPlay } from "@/components/live/sign-in-to-play";
import { Button } from "@/components/ui/button";
import { findGame } from "@/config/games";
import { features } from "@/config/site";
import { formatNumber, timeAgo } from "@/lib/format";
import type { MatchResult } from "@/lib/live";
import { getLobby } from "@/server/live";
import { getUserId } from "@/server/session";

export const metadata: Metadata = { title: "Live matches" };

const outcomes: Record<MatchResult, string> = { win: "Won", loss: "Lost", draw: "Drew", forfeit: "Didn't finish" };

function List({ title, id, empty, children }: { title: string; id: string; empty?: string; children?: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {empty ? <p className="mt-2 max-w-[52ch] text-muted-foreground">{empty}</p> : <ul className="mt-2 divide-y border-y">{children}</ul>}
    </section>
  );
}

export default async function LivePage() {
  if (!features.accounts) return <AccountsOff title="Live matches" />;
  const userId = await getUserId();
  if (!userId) return <SignInToPlay />;
  const { current, invitations, open, ratings, history } = await getLobby(userId);
  const now = new Date();

  return (
    <>
      <KeepFresh />
      <h1 className="text-3xl font-semibold tracking-tight">Live matches</h1>
      <p className="mt-3 max-w-[60ch] leading-relaxed text-muted-foreground">
        Everyone in a room gets the same puzzle at the same moment. The highest score wins.
      </p>
      {current && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary bg-surface p-4">
          <p>You&apos;re still in room {current}.</p>
          <Button asChild>
            <Link href={`/live/${current}`}>Go back in</Link>
          </Button>
        </div>
      )}
      <div className="mt-8 grid grid-cols-1 gap-x-16 gap-y-10 lg:grid-cols-[22rem_1fr]">
        <div className="space-y-8">
          <JoinByCode />
          <CreateRoom />
        </div>
        <div className="space-y-10">
          {invitations.length > 0 && (
            <List title="Invitations" id="invitations-title">
              {invitations.map(({ code, from, gameId, level }) => (
                <li key={code} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
                  <div>
                    <p className="font-medium wrap-anywhere">{from} invited you</p>
                    <p className="text-sm text-muted-foreground">
                      {findGame(gameId)?.name}, level {level}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <DeclineInvitation code={code} />
                    <Button asChild>
                      <Link href={`/live/${code}`}>Join</Link>
                    </Button>
                  </div>
                </li>
              ))}
            </List>
          )}
          <List title="Open rooms" id="open-title" empty={open.length ? undefined : "No public rooms are open right now. Open one and share its code."}>
            {open.map(({ code, host, gameId, level, players, maxPlayers }) => (
              <li key={code} className="flex items-center justify-between gap-4 py-4">
                <div className="min-w-0">
                  <p className="font-medium">
                    {findGame(gameId)?.name}, level {level}
                  </p>
                  <p className="text-sm wrap-anywhere text-muted-foreground">
                    {host}, {players} of {maxPlayers} players
                  </p>
                </div>
                <Button variant="outline" asChild>
                  <Link href={`/live/${code}`} aria-label={`Join ${host}'s room`}>
                    Join
                  </Link>
                </Button>
              </li>
            ))}
          </List>
          {ratings.length > 0 && (
            <List title="Your ratings" id="ratings-title">
              {ratings.map(({ gameId, rating, wins, losses, draws }) => (
                <li key={gameId} className="flex items-baseline justify-between gap-4 py-3">
                  <div>
                    <p className="font-medium">{findGame(gameId)?.name}</p>
                    <p className="text-sm text-muted-foreground tabular-nums">
                      {wins} won, {losses} lost, {draws} drawn
                    </p>
                  </div>
                  <p className="text-lg font-medium tabular-nums">{formatNumber(rating)}</p>
                </li>
              ))}
            </List>
          )}
          <List title="Recent matches" id="matches-title" empty={history.length ? undefined : "Matches you finish are listed here."}>
            {history.map((m) => (
              <li key={m.id} className="flex items-baseline justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium wrap-anywhere">
                    {outcomes[m.result]} against {m.others.map((o) => o.name).join(", ") || "a former player"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {findGame(m.gameId)?.name}, level {m.level}, {timeAgo(new Date(m.finishedAt), now)}
                  </p>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <p className="font-medium">
                    {formatNumber(m.score)}
                    {m.others.length > 0 && ` to ${m.others.map((o) => formatNumber(o.score)).join(", ")}`}
                  </p>
                  <p className="text-sm text-muted-foreground">{m.change === null ? "Friendly" : `Rating ${m.change > 0 ? "+" : m.change < 0 ? "−" : ""}${Math.abs(m.change)}`}</p>
                </div>
              </li>
            ))}
          </List>
        </div>
      </div>
    </>
  );
}
