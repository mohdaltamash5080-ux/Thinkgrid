"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, type TooltipContentProps, XAxis, YAxis } from "recharts";
import type { Series } from "@/lib/performance";
import { type ChartFormat, formatValue } from "./format";

export interface ChartSeries {
  name: string;
  values: Series;
}
export interface TrendChartProps {
  title: string;
  labels: readonly string[];
  series: readonly ChartSeries[];
  format: ChartFormat;
  kind: "line" | "bar";
}

const colour = (i: number) => `var(--chart-${i + 1})`;
const axis = { tick: { fill: "var(--muted-foreground)", fontSize: 12 }, tickLine: false, axisLine: false } as const;

export default function TrendChart({ title, labels, series, format, kind }: TrendChartProps) {
  const data = labels.map((label, i) => ({ label, ...Object.fromEntries(series.map((s, n) => [`s${n}`, s.values[i]])) }));
  const shared = { data, margin: { top: 8, right: 12, bottom: 0, left: 0 }, title } as const;
  const furniture = (
    <>
      <CartesianGrid vertical={false} stroke="var(--border)" />
      <XAxis dataKey="label" {...axis} minTickGap={28} tickMargin={10} />
      <YAxis
        {...axis}
        width={52}
        allowDecimals={format === "percent"}
        domain={format === "percent" ? [0, 1] : [0, "auto"]}
        // Milliseconds are named in the note above, and would wrap here.
        tickFormatter={(value: number) => formatValue(format === "ms" ? "number" : format, value)}
      />
      <Tooltip
        isAnimationActive={false}
        cursor={kind === "line" ? { stroke: "var(--muted-foreground)", strokeWidth: 1 } : { fill: "var(--tile)", opacity: 0.6 }}
        content={(props: TooltipContentProps) => <Readout {...props} series={series} format={format} />}
      />
    </>
  );

  return (
    <ResponsiveContainer width="100%" height={240}>
      {kind === "bar" ? (
        <BarChart {...shared}>
          {furniture}
          <Bar dataKey="s0" fill={colour(0)} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      ) : (
        <LineChart {...shared}>
          {furniture}
          {series.map(({ name }, i) => (
            <Line
              key={name}
              dataKey={`s${i}`}
              stroke={colour(i)}
              strokeWidth={2}
              // Joins across days without play. The dots mark the days that have a value.
              connectNulls
              type="linear"
              dot={{ r: 4, fill: colour(i), stroke: "var(--background)", strokeWidth: 2 }}
              activeDot={{ r: 6, stroke: "var(--background)", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      )}
    </ResponsiveContainer>
  );
}

function Readout({ active, label, payload, series, format }: TooltipContentProps & Pick<TrendChartProps, "series" | "format">) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-control border bg-surface px-3 py-2 text-sm shadow-lg">
      <p className="text-muted-foreground">{label}</p>
      <ul className="mt-1 space-y-1">
        {payload.map((item) => {
          const index = Number(String(item.dataKey).slice(1));
          return (
            <li key={index} className="flex items-center gap-2">
              <span aria-hidden className="h-0.5 w-3.5" style={{ background: colour(index) }} />
              <span className="font-medium tabular-nums">{formatValue(format, Number(item.value))}</span>
              <span className="text-muted-foreground">{series[index]?.name}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
