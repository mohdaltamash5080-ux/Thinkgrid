import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { findGame, playPath } from "@/config/games";
import type { Recommendation, WeekSummary } from "@/lib/dashboard-stats";
import { formatNumber, formatPercent, timeAgo, timeUntil } from "@/lib/format";
import type { LevelProgress } from "@/lib/progression";
import { cn } from "@/lib/utils";
import type { Attempt } from "@/server/challenges";
import type { getDashboard } from "@/server/dashboard";

type Dashboard = Awaited<ReturnType<typeof getDashboard>>;

export function Panel({ title, id, className, children }: { title: string; id: string; className?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={cn("bg-background p-6 lg:p-8", className)}>
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function LevelBar({ level, xp }: { level: LevelProgress; xp: number }) {
  return (
    <div className="w-full sm:w-72">
      <div className="flex items-baseline justify-between">
        <p className="text-lg font-semibold">Level {level.level}</p>
        <p className="text-sm text-muted-foreground tabular-nums">{formatNumber(xp)} XP in total</p>
      </div>
      <div
        role="progressbar"
        aria-label={`Progress to level ${level.level + 1}`}
        aria-valuemin={0}
        aria-valuemax={level.needed}
        aria-valuenow={level.earned}
        className="mt-2 h-2 overflow-hidden rounded-full bg-tile"
      >
        <div className="h-full bg-primary" style={{ width: `${(level.earned / level.needed) * 100}%` }} />
      </div>
      <p className="mt-2 text-sm text-muted-foreground tabular-nums">
        {formatNumber(level.needed - level.earned)} XP to level {level.level + 1}
      </p>
    </div>
  );
}

function attemptText(attempt: Attempt, xp: number) {
  if (attempt === undefined) return `One try, ${xp} extra XP for scoring.`;
  return attempt === null ? "Your try was started but not finished." : `You scored ${formatNumber(attempt)}.`;
}

export function ChallengesPanel({ challenges, now }: Pick<Dashboard, "challenges" | "now">) {
  return (
    <Panel title="Challenges" id="challenges-title" className="bg-surface">
      <p className="mt-1 text-muted-foreground">The same puzzle for everyone, with its own ranking.</p>
      <ul className="mt-3 divide-y">
        {challenges.map(({ id, cadence, gameId, level, xp, endsAt, attempt }) => (
          <li key={id} className="py-5">
            <div className="flex items-start justify-between gap-6">
              <div>
                <h3 className="font-medium">
                  {cadence === "daily" ? "Daily" : "Weekly"}: {findGame(gameId)?.name}, level {level}
                </h3>
                <p className="mt-0.5 text-[0.9375rem] text-muted-foreground">{attemptText(attempt, xp)}</p>
                <p className="mt-0.5 text-[0.9375rem] text-muted-foreground">Ends {timeUntil(endsAt, now)}.</p>
              </div>
              <Button asChild variant={attempt === undefined ? "primary" : "outline"}>
                <Link href={`/challenges/${cadence}`} aria-label={`${attempt === undefined ? "Open" : "See ranking for"} the ${cadence} challenge`}>
                  {attempt === undefined ? "Open" : "Ranking"}
                </Link>
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const weekday = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en", { weekday: "short", timeZone: "UTC" });

export function WeekPanel({ week, streak, longestStreak }: { week: WeekSummary; streak: number; longestStreak: number }) {
  const stats = [
    { label: "Rounds", value: formatNumber(week.rounds) },
    { label: "Accuracy", value: week.accuracy === null ? "None yet" : formatPercent(week.accuracy) },
    { label: "Time played", value: `${formatNumber(week.minutes)} min` },
  ];
  return (
    <Panel title="Your week" id="week-title">
      <p className="mt-1 text-muted-foreground">
        {streak > 0 ? `${streak}-day streak. ` : "No streak right now. "}
        {longestStreak > 0 && `Your longest is ${longestStreak} ${longestStreak === 1 ? "day" : "days"}.`}
      </p>
      <ol className="mt-6 grid grid-cols-7 gap-1.5 sm:gap-2" aria-label="Rounds played each day">
        {week.days.map(({ day, rounds }) => (
          <li key={day} className="text-center">
            <span
              className={cn(
                "flex aspect-square items-center justify-center rounded-tile font-medium tabular-nums",
                rounds ? "bg-primary text-primary-foreground" : "bg-tile",
              )}
            >
              {rounds || <span className="sr-only">0</span>}
            </span>
            <span className="mt-1.5 block text-xs text-muted-foreground">{weekday(day)}</span>
          </li>
        ))}
      </ol>
      <dl className="mt-8 grid grid-cols-3 gap-4">
        {stats.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-lg font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

export function ActivityPanel({ recent, now }: { recent: Dashboard["recent"]; now: Date }) {
  return (
    <Panel title="Recent rounds" id="activity-title">
      {recent.length === 0 ? (
        <p className="mt-3 max-w-[48ch] leading-relaxed text-muted-foreground">
          Nothing here yet. Finish a round of any game and it will show up with your score and accuracy.
        </p>
      ) : (
        <ul className="mt-3 divide-y">
          {recent.map((round) => (
            <li key={round.id} className="flex items-baseline justify-between gap-4 py-3">
              <div>
                <p className="font-medium">{round.game}</p>
                <p className="text-sm text-muted-foreground">{timeAgo(round.playedAt, now)}</p>
              </div>
              <div className="text-right tabular-nums">
                <p className="font-medium">{formatNumber(round.score)}</p>
                <p className="text-sm text-muted-foreground">{formatPercent(round.accuracy)} accurate</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function reason({ daysSince }: Recommendation) {
  if (daysSince === null) return "You haven't played this in the last 30 days.";
  if (daysSince <= 0) return "Played today.";
  return daysSince === 1 ? "Last played yesterday." : `Last played ${daysSince} days ago.`;
}

export function RecommendedPanel({ recommendations }: Pick<Dashboard, "recommendations">) {
  return (
    <Panel title="Play next" id="recommended-title">
      <ul className="mt-1 divide-y">
        {recommendations.slice(0, 3).map((item) => (
          <li key={item.game.id} className="flex items-center justify-between gap-6 py-5">
            <div>
              <h3 className="font-medium">
                {item.game.name}, level {item.next.level}
              </h3>
              <p className="mt-0.5 text-[0.9375rem] text-muted-foreground">
                {reason(item)}
              </p>
            </div>
            <Button variant="outline" asChild>
              <Link href={playPath(item.game.id)} aria-label={`Play ${item.game.name}`}>
                Play
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
