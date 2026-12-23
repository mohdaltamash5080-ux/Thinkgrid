import { cn } from "@/lib/utils";
import { formatValue } from "./format";
import { LazyTrendChart } from "./lazy-trend-chart";
import type { TrendChartProps } from "./trend-chart";

const swatches = ["bg-chart-1", "bg-chart-2", "bg-chart-3"] as const;

interface ChartPanelProps extends TrendChartProps {
  note: string;
  empty: string;
  className?: string;
}

/** A titled chart with its legend, an empty state, and the same numbers as a table. */
export function ChartPanel({ note, empty, className, ...chart }: ChartPanelProps) {
  const { title, labels, series, format } = chart;
  const hasData = series.some(({ values }) => values.some((value) => value));
  const filled = labels.map((_, i) => i).filter((i) => series.some(({ values }) => values[i]));

  return (
    <section aria-label={title} className={cn("min-w-0 bg-background p-6 lg:p-8", className)}>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-[0.9375rem] text-muted-foreground">{note}</p>
      {!hasData ? (
        <p className="mt-6 flex min-h-40 items-center rounded-tile border border-dashed px-6 text-muted-foreground">{empty}</p>
      ) : (
        <>
          {series.length > 1 && (
            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {series.map(({ name }, i) => (
                <li key={name} className="flex items-center gap-2">
                  <span aria-hidden className={cn("h-0.5 w-4", swatches[i])} />
                  {name}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-5">
            <LazyTrendChart {...chart} />
          </div>
          <details className="mt-4 text-sm">
            <summary className="w-fit cursor-pointer text-muted-foreground hover:text-foreground">Show as a table</summary>
            <div className="mt-3 max-h-72 overflow-auto" tabIndex={0} role="region" aria-label={`${title}, table`}>
              <table className="w-full text-left tabular-nums">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th scope="col" className="py-2 pr-4 font-normal">
                      From
                    </th>
                    {series.map(({ name }) => (
                      <th key={name} scope="col" className="py-2 pr-4 font-normal">
                        {name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filled.map((i) => (
                    <tr key={labels[i]} className="border-b">
                      <th scope="row" className="py-2 pr-4 font-normal">
                        {labels[i]}
                      </th>
                      {series.map(({ name, values }) => {
                        const value = values[i];
                        return (
                          <td key={name} className="py-2 pr-4">
                            {value === null || value === undefined ? "None" : formatValue(format, value)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
