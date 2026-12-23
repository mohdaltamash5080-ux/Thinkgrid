const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export const formatNumber = (value: number) => value.toLocaleString("en");
export const formatPercent = (value: number) => `${Math.round(value * 100)}%`;

export function timeAgo(then: Date, now: Date): string {
  const seconds = Math.round((then.getTime() - now.getTime()) / 1000);
  const units = [["day", 86_400], ["hour", 3600], ["minute", 60]] as const;
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return relative.format(Math.trunc(seconds / size), unit);
  }
  return "just now";
}

/** 65,000 ms becomes "1:05". Rounds up, so the clock shows 0:00 only when time is gone. */
export function formatClock(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** "in 5 hours". Rounds down, so it never promises time that isn't there. */
export function timeUntil(then: Date, now: Date): string {
  const minutes = Math.max(1, Math.floor((then.getTime() - now.getTime()) / 60_000));
  if (minutes >= 2880) return relative.format(Math.floor(minutes / 1440), "day");
  if (minutes >= 120) return relative.format(Math.floor(minutes / 60), "hour");
  return relative.format(minutes, "minute");
}

export const formatDate = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
