import type { Metadata } from "next";
import { SummaryPanel } from "@/components/analytics/summary-panel";
import { ChartPanel } from "@/components/charts/chart-panel";
import { ChipLinks } from "@/components/ui/chip-links";
import { findGame, type GameId } from "@/config/games";
import { formatNumber, formatPercent } from "@/lib/format";
import { isRange, type RangeId, ranges } from "@/lib/performance";
import { getAnalytics } from "@/server/analytics";
import { geminiEnabled } from "@/server/gemini";

export const metadata: Metadata = { title: "Analytics" };

export default async function AnalyticsPage({ searchParams }: PageProps<"/analytics">) {
  const { range: asked } = await searchParams;
  const range: RangeId = isRange(asked) ? asked : "days";
  const { unit } = ranges[range];
  const { report, summary } = await getAnalytics(range);
  const { labels, totals } = report;
  const bestOf = (...ids: GameId[]) => ids.map((id) => ({ name: findGame(id)!.name, values: report.best(id) }));

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Analytics</h1>
      <p className="mt-3 max-w-[64ch] leading-relaxed text-muted-foreground">
        How your saved rounds have gone. These describe games, and are not a measure of intelligence or a check on your
        health.
      </p>
      <div className="mt-8">
        <ChipLinks
          label="Date range"
          items={Object.entries(ranges).map(([id, { label }]) => ({ label, href: `/analytics?range=${id}`, current: id === range }))}
        />
      </div>

      <dl className="mt-8 flex flex-wrap gap-x-14 gap-y-5">
        {[
          { label: "Rounds", value: formatNumber(totals.rounds) },
          { label: "Accuracy", value: totals.accuracy === null ? "None yet" : formatPercent(totals.accuracy) },
          { label: "Time played", value: `${formatNumber(totals.minutes)} min` },
        ].map(({ label, value }) => (
          <div key={label}>
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tracking-tight">{value}</dd>
          </div>
        ))}
      </dl>

      {summary && <SummaryPanel key={range} summary={summary} range={range} canAskGemini={geminiEnabled()} />}

      <div className="mt-8 grid gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-2">
        <ChartPanel
          title="Rounds played"
          note={`Saved rounds each ${unit}, across every game.`}
          kind="bar"
          format="number"
          labels={labels}
          series={[{ name: "Rounds", values: report.rounds }]}
          empty="No rounds in this range. Play one and it will show up here."
        />
        <ChartPanel
          title="Accuracy"
          note={`Share of answers that were right each ${unit}.`}
          kind="line"
          format="percent"
          labels={labels}
          series={[{ name: "Accuracy", values: report.accuracy }]}
          empty="No rounds in this range."
        />
        <ChartPanel
          title="Memory"
          note={`Best score each ${unit}. Higher levels can score more.`}
          kind="line"
          format="number"
          labels={labels}
          series={bestOf("memory-matrix", "dual-n-back")}
          empty="Play Memory Matrix or Dual N-Back to start this chart."
        />
        <ChartPanel
          title="Logic"
          note={`Best score each ${unit}. Higher levels can score more.`}
          kind="line"
          format="number"
          labels={labels}
          series={bestOf("pattern-iq", "sudoku", "logic-detective")}
          empty="Play Pattern IQ, Sudoku or Logic Detective to start this chart."
        />
        <ChartPanel
          title="Reaction time"
          note={`Your quickest typical reaction each ${unit}, in milliseconds. Lower is faster.`}
          kind="line"
          format="ms"
          labels={labels}
          series={(["reaction-speed", "stroop"] as const).map((id) => ({ name: findGame(id)!.name, values: report.reaction(id) }))}
          empty="Play Reaction Speed or Stroop Challenge to start this chart."
          className="lg:col-span-2"
        />
      </div>
    </>
  );
}
