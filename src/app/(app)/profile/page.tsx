import type { Metadata } from "next";
import Link from "next/link";
import { LevelBar } from "@/components/dashboard/panels";
import { Avatar } from "@/components/profile/avatar";
import { Button } from "@/components/ui/button";
import { formatClock, formatDate, formatNumber, formatPercent, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getProfilePage } from "@/server/profile";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage({ searchParams }: PageProps<"/profile">) {
  const { before } = await searchParams;
  const from = typeof before === "string" && !Number.isNaN(Date.parse(before)) ? before : null;
  const data = await getProfilePage(from);
  const { profile, facts } = data;
  const now = new Date();
  const unlocked = data.achievements.filter((a) => a.unlockedAt).length;

  const stats = [
    { label: "Rounds that scored", value: formatNumber(facts.rounds) },
    { label: "Flawless rounds", value: formatNumber(facts.flawless) },
    { label: "Best score", value: facts.bestScore ? formatNumber(facts.bestScore) : "None yet" },
    { label: "Current streak", value: `${data.streak} ${data.streak === 1 ? "day" : "days"}` },
    { label: "Longest streak", value: `${data.longestStreak} ${data.longestStreak === 1 ? "day" : "days"}` },
    { label: "Quickest reaction", value: facts.fastestReaction === null ? "None yet" : `${facts.fastestReaction} ms` },
  ];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div className="flex min-w-0 items-center gap-5">
          <Avatar avatarKey={profile.avatarKey} className="size-20 rounded-xl" />
          <div className="min-w-0">
            <h1 className="text-3xl font-semibold tracking-tight wrap-anywhere">{profile.displayName}</h1>
            <p className="mt-1 wrap-anywhere text-muted-foreground">
              {profile.username}, joined {formatDate(profile.joined)}
            </p>
          </div>
        </div>
        <LevelBar level={data.level} xp={data.xp} />
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button variant="outline" asChild>
          <Link href="/settings">Edit profile and settings</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href="/analytics">See your analytics</Link>
        </Button>
      </div>

      <section aria-labelledby="stats-title" className="mt-12">
        <h2 id="stats-title" className="text-xl font-semibold">
          Statistics
        </h2>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
          {stats.map(({ label, value }) => (
            <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-xl font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <h3 className="mt-10 font-semibold">Best score in each game</h3>
        <dl className="mt-3 grid gap-x-10 sm:grid-cols-2">
          {data.bests.map(({ id, name, best }) => (
            <div key={id} className="flex justify-between gap-4 border-b py-2.5">
              <dt>{name}</dt>
              <dd className={cn("tabular-nums", best === null ? "text-muted-foreground" : "font-medium")}>{best === null ? "None yet" : formatNumber(best)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="achievements-title" className="mt-14">
        <h2 id="achievements-title" className="text-xl font-semibold">
          Achievements
        </h2>
        <p className="mt-1 text-muted-foreground">
          {unlocked} of {data.achievements.length} unlocked
        </p>
        <ul className="mt-5 grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2">
          {data.achievements.map((a) => (
            <li key={a.id} className={cn("flex gap-4 p-5", a.unlockedAt ? "bg-surface" : "bg-background")}>
              <span aria-hidden className={cn("mt-0.5 size-5 shrink-0 rounded-[4px]", a.unlockedAt ? "bg-primary" : "border-2 border-muted-foreground/50")} />
              <div className="min-w-0 flex-1">
                <h3 className="font-medium">{a.name}</h3>
                <p className="text-[0.9375rem] text-muted-foreground">{a.description}</p>
                <p className="mt-2 text-sm text-muted-foreground tabular-nums">
                  {a.unlockedAt
                    ? `Unlocked ${formatDate(a.unlockedAt)}`
                    : `${a.target > 1 ? `${formatNumber(a.progress)} of ${formatNumber(a.target)}` : "Not yet"}, worth ${a.xp} XP`}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="history-title" className="mt-14">
        <h2 id="history-title" className="text-xl font-semibold">
          {from ? "Earlier rounds" : "Game history"}
        </h2>
        {data.rounds.length === 0 ? (
          <p className="mt-3 text-muted-foreground">{from ? "There's nothing earlier than this." : "Finish a round and it will be listed here."}</p>
        ) : (
          <table className="mt-4 w-full text-left tabular-nums">
            <thead>
              <tr className="border-b text-sm text-muted-foreground">
                <th scope="col" className="py-3 font-normal">Game</th>
                <th scope="col" className="py-3 text-right font-normal">Score</th>
                <th scope="col" className="py-3 text-right font-normal">Accuracy</th>
                <th scope="col" className="py-3 text-right font-normal max-sm:hidden">Time</th>
                <th scope="col" className="py-3 text-right font-normal max-sm:hidden">XP</th>
              </tr>
            </thead>
            <tbody>
              {data.rounds.map((round) => (
                <tr key={round.id} className="border-b">
                  <th scope="row" className="py-3 font-normal">
                    <span className="block font-medium">{round.game}</span>
                    <span className="text-sm text-muted-foreground">{timeAgo(round.playedAt, now)}</span>
                  </th>
                  <td className="text-right">{formatNumber(round.score)}</td>
                  <td className="text-right">{formatPercent(round.accuracy)}</td>
                  <td className="text-right max-sm:hidden">{formatClock(round.durationMs)}</td>
                  <td className="text-right max-sm:hidden">{round.xp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="mt-5 flex gap-3">
          {from && (
            <Button variant="outline" asChild>
              <Link href="/profile#history-title">Newest rounds</Link>
            </Button>
          )}
          {data.older && (
            <Button variant="outline" asChild>
              <Link href={`/profile?before=${encodeURIComponent(data.older)}#history-title`}>Earlier rounds</Link>
            </Button>
          )}
        </div>
      </section>
    </>
  );
}
