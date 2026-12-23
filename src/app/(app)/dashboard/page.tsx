import type { Metadata } from "next";
import { ActivityPanel, ChallengesPanel, LevelBar, RecommendedPanel, WeekPanel } from "@/components/dashboard/panels";
import { getDashboard } from "@/server/dashboard";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const data = await getDashboard();
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <h1 className="text-3xl font-semibold tracking-tight wrap-anywhere">Hello, {data.displayName}</h1>
        <LevelBar level={data.level} xp={data.xp} />
      </div>
      <div className="mt-10 grid gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-2">
        <ChallengesPanel challenges={data.challenges} now={data.now} />
        <WeekPanel week={data.week} streak={data.streak} longestStreak={data.longestStreak} />
        <ActivityPanel recent={data.recent} now={data.now} />
        <RecommendedPanel recommendations={data.recommendations} />
      </div>
    </>
  );
}
