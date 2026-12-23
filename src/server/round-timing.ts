/** Clocks and networks are imprecise. This much disagreement is ignored. */
export const CLOCK_SLACK_MS = 1500;
/** Countdown, loading, and a slow connection when sending the result. */
export const OVERHEAD_MS = 20_000;

/** Whether these moves could have been made in the time that really passed. */
export const isPlausible = (grade: { durationMs: number; minimumMs: number }, elapsedMs: number) =>
  Math.max(grade.minimumMs, grade.durationMs) <= elapsedMs + CLOCK_SLACK_MS;

/**
 * The browser reports how long a round took. If far more time has passed on the
 * server, the report is raised, so claiming a quick round does not earn a speed bonus.
 */
export function correctDuration(moves: unknown, elapsedMs: number, maxMs: number, overheadMs = OVERHEAD_MS): unknown {
  if (typeof moves !== "object" || moves === null || !("ms" in moves) || typeof moves.ms !== "number") return moves;
  return { ...moves, ms: Math.min(Math.max(moves.ms, elapsedMs - overheadMs), Math.max(moves.ms, maxMs)) };
}
