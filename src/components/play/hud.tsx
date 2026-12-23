import type { ReactNode } from "react";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Progress on the left, time on the right, and a bar that empties. */
export function Hud({ progress, leftMs, limitMs }: { progress: ReactNode; leftMs?: number; limitMs?: number }) {
  const timed = leftMs !== undefined && limitMs !== undefined;
  const low = timed && leftMs < Math.min(10_000, limitMs * 0.25);
  return (
    <div className="mb-5 md:mb-8">
      <div className="flex items-baseline justify-between gap-4 text-[0.9375rem] tabular-nums">
        <p>{progress}</p>
        {timed && (
          <p role="timer" aria-label="Time left" className={cn(low ? "font-medium text-danger" : "text-muted-foreground")}>
            {formatClock(leftMs)}
          </p>
        )}
      </div>
      {timed && (
        <div aria-hidden className="mt-2 h-1 overflow-hidden rounded-full bg-tile">
          <div className={cn("h-full origin-left", low ? "bg-danger" : "bg-signal")} style={{ transform: `scaleX(${leftMs / limitMs})` }} />
        </div>
      )}
    </div>
  );
}
