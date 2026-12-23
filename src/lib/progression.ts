/** XP to go from `level` to the next: 100, 150, 200 and so on. */
export const xpForNext = (level: number) => 50 + 50 * level;

export interface LevelProgress {
  level: number;
  /** XP earned inside the current level. */
  earned: number;
  /** XP the current level takes in total. */
  needed: number;
}

export function levelFromXp(xp: number): LevelProgress {
  let level = 1;
  let earned = Math.max(0, Math.floor(xp));
  while (earned >= xpForNext(level)) earned -= xpForNext(level++);
  return { level, earned, needed: xpForNext(level) };
}

/** Moves a YYYY-MM-DD day by whole days. */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The stored streak only changes when someone plays, so a missed day has to be noticed when it is read. */
export function activeStreak(stored: number, lastPlayedOn: string | null, today: string): number {
  return lastPlayedOn !== null && lastPlayedOn >= addDays(today, -1) ? stored : 0;
}
