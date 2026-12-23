import { MAX_DIFFICULTY, scoreFor } from "@/games/core/engine";

/** One finished round of a game. Lists are newest first. */
export interface FormRound {
  level: number;
  score: number;
  accuracy: number;
}

export interface Suggestion {
  level: number;
  change: "start" | "up" | "stay" | "down";
  /** Why, in words for the player. */
  reason: string;
}

const STRONG = 0.92;
const GOOD = 0.72;
const POOR = 0.35;

/**
 * Picks the next level from recent rounds. A score already combines accuracy
 * with completion time, so its share of the level's maximum is a fair measure of both.
 *
 * One outstanding round, or two good ones running, moves up. Two poor ones
 * running move down. It never moves more than one level, and a single bad
 * round changes nothing. The player can always choose another level.
 */
export function suggestLevel(form: readonly FormRound[]): Suggestion {
  const last = form[0];
  if (!last) return { level: 1, change: "start", reason: "A gentle start. The level moves with how you do." };

  const { level } = last;
  const share = (round: FormRound) => round.score / scoreFor(round.level, 1);
  // Only rounds since the level last changed say anything about this level.
  const changedAt = form.findIndex((round) => round.level !== level);
  const here = form.slice(0, changedAt === -1 ? 10 : changedAt);
  const lastTwo = (test: (round: FormRound) => boolean) => here.length >= 2 && here.slice(0, 2).every(test);

  if (share(last) >= STRONG || lastTwo((round) => share(round) >= GOOD)) {
    if (level === MAX_DIFFICULTY) return { level, change: "stay", reason: "You're doing well on the top level." };
    const reason = share(last) >= STRONG ? "Your last round was close to perfect." : "Your last two rounds here went well.";
    return { level: level + 1, change: "up", reason };
  }
  if (level > 1 && lastTwo((round) => share(round) < POOR)) {
    return { level: level - 1, change: "down", reason: "The last two rounds here were tough. One level down should flow better." };
  }
  if (last.accuracy >= 0.9 && share(last) < GOOD) {
    return { level, change: "stay", reason: "Your answers are right. Getting quicker here will move you up." };
  }
  return { level, change: "stay", reason: share(last) >= GOOD ? "One more round like that moves you up." : "This level still has something to give." };
}
