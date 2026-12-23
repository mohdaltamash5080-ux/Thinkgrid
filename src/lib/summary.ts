import { findGame, type GameId, games, type GameInfo } from "@/config/games";
import { type FormRound, suggestLevel, type Suggestion } from "./adaptive";
import { formatNumber, formatPercent } from "./format";
import type { PerformanceRow } from "./performance";

export type RecentForm = Partial<Record<GameId, readonly FormRound[]>>;

export interface GameFacts {
  game: GameInfo;
  rounds: number;
  best: number;
  accuracy: number;
  /** Change in accuracy from the first half of the range to the second, or null without enough rounds in both. */
  trend: number | null;
  next: Suggestion;
}

export interface Recommendation {
  gameId: GameId;
  level: number;
  reason: string;
}

export interface SummaryText {
  summary: string;
  recommendation: Recommendation;
}

/** Fewer rounds than this in half a range says too little to call it a trend. */
const ENOUGH = 3;

export function gatherFacts(rows: readonly PerformanceRow[], form: RecentForm, periods: readonly string[]): GameFacts[] {
  const middle = periods[Math.floor(periods.length / 2)] ?? "";
  return games.flatMap((game) => {
    const own = rows.filter((row) => row.game === game.id && periods.includes(row.start));
    if (own.length === 0) return [];
    const half = (list: readonly PerformanceRow[]) => {
      const rounds = list.reduce((n, r) => n + r.rounds, 0);
      return { rounds, accuracy: rounds ? list.reduce((n, r) => n + r.accuracySum, 0) / rounds : 0 };
    };
    const [before, after, all] = [half(own.filter((r) => r.start < middle)), half(own.filter((r) => r.start >= middle)), half(own)];
    return [{
      game,
      rounds: all.rounds,
      best: Math.max(...own.map((r) => r.best)),
      accuracy: all.accuracy,
      trend: before.rounds >= ENOUGH && after.rounds >= ENOUGH ? after.accuracy - before.accuracy : null,
      next: suggestLevel(form[game.id] ?? []),
    }];
  });
}

/** A game that is ready for a harder level, or else one that has not been played. */
export function recommendNext(facts: readonly GameFacts[], form: RecentForm): Recommendation {
  const ready = facts.filter((f) => f.next.change === "up").sort((a, b) => a.rounds - b.rounds)[0];
  if (ready) return { gameId: ready.game.id, level: ready.next.level, reason: `${ready.next.reason} Level ${ready.next.level} is next.` };
  const unplayed = games.find((game) => !facts.some((f) => f.game.id === game.id));
  if (unplayed) {
    return { gameId: unplayed.id, level: suggestLevel(form[unplayed.id] ?? []).level, reason: `You haven't played it in this range. ${unplayed.description}` };
  }
  const least = [...facts].sort((a, b) => a.rounds - b.rounds)[0]!;
  return { gameId: least.game.id, level: least.next.level, reason: `It's the one you've played least here. ${least.next.reason}` };
}

/** Built from fixed sentences, so it always works and is always right. */
export function writeSummary(facts: readonly GameFacts[], form: RecentForm, range: string): SummaryText | null {
  if (facts.length === 0) return null;
  const rounds = facts.reduce((n, f) => n + f.rounds, 0);
  const accuracy = facts.reduce((n, f) => n + f.accuracy * f.rounds, 0) / rounds;
  const top = [...facts].sort((a, b) => b.best - a.best)[0]!;
  const trends = facts.filter((f) => f.trend !== null).sort((a, b) => b.trend! - a.trend!);
  const points = (f: GameFacts) => Math.round(Math.abs(f.trend!) * 100);
  const [up, down] = [trends[0], trends.at(-1)];

  const sentences = [
    `In the ${range.toLowerCase()} you finished ${formatNumber(rounds)} ${rounds === 1 ? "round" : "rounds"} across ${facts.length} ${facts.length === 1 ? "game" : "games"}, with ${formatPercent(accuracy)} of answers right.`,
    `Your highest score was ${formatNumber(top.best)} in ${top.game.name}.`,
    up && up.trend! > 0.03 && `Accuracy in ${up.game.name} rose by ${points(up)} points between the first half and the second.`,
    down && down.trend! < -0.03 && `In ${down.game.name} it slipped by ${points(down)} points.`,
    trends.length === 0 && "There aren't enough rounds of any one game yet to show a trend.",
  ].filter(Boolean);
  return { summary: sentences.join(" "), recommendation: recommendNext(facts, form) };
}

/** Everything Gemini is told. No name, email or id. */
export function factsAsText(facts: readonly GameFacts[], range: string): string {
  const lines = facts.map((f) => {
    const change = f.trend === null ? "too few rounds for a trend" : `accuracy ${f.trend >= 0 ? "up" : "down"} ${Math.round(Math.abs(f.trend) * 100)} points from the first half to the second`;
    return `- ${f.game.name} (${f.game.id}, ${f.game.skill}): ${f.rounds} rounds, best score ${f.best} of 1000, accuracy ${formatPercent(f.accuracy)}, ${change}. Suggested level ${f.next.level} of 8. ${f.next.reason}`;
  });
  const missing = games.filter((g) => !facts.some((f) => f.game.id === g.id)).map((g) => `${g.name} (${g.id})`);
  return `Range: ${range.toLowerCase()}.\n${lines.join("\n")}${missing.length ? `\nNot played in this range: ${missing.join(", ")}.` : ""}`;
}

export const gameName = (id: GameId) => findGame(id)!.name;
