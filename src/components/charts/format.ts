import { formatNumber, formatPercent } from "@/lib/format";

export type ChartFormat = "number" | "percent" | "ms";

export function formatValue(format: ChartFormat, value: number): string {
  if (format === "percent") return formatPercent(value);
  return format === "ms" ? `${formatNumber(Math.round(value))} ms` : formatNumber(value);
}
