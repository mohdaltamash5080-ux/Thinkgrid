/** What a player has done so far, as counted by get_player_facts in the database. */
export interface PlayerFacts {
  /** Rounds that scored. */
  rounds: number;
  games: number;
  /** Rounds with every answer right. */
  flawless: number;
  bestScore: number;
  longestStreak: number;
  /** Fastest typical reaction in Reaction Speed, in milliseconds. */
  fastestReaction: number | null;
  dailies: number;
  weeklies: number;
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  xp: number;
  target: number;
  progress(facts: PlayerFacts): number;
}

/**
 * Every achievement marks something played or learned. None needs luck, spending
 * or inviting people. The ids and XP are repeated in the database migration, and
 * a test keeps the two in step.
 */
export const achievements: readonly Achievement[] = [
  { id: "first-round", name: "First move", description: "Score in any game.", xp: 10, target: 1, progress: (f) => f.rounds },
  { id: "all-games", name: "Full set", description: "Score in all eight games.", xp: 50, target: 8, progress: (f) => f.games },
  { id: "flawless", name: "Flawless", description: "Finish a round with every answer right.", xp: 20, target: 1, progress: (f) => f.flawless },
  { id: "flawless-ten", name: "Clean sheet", description: "Finish ten flawless rounds.", xp: 60, target: 10, progress: (f) => f.flawless },
  { id: "score-500", name: "Halfway up", description: "Score 500 in a round.", xp: 25, target: 500, progress: (f) => f.bestScore },
  { id: "score-800", name: "Top shelf", description: "Score 800 in a round.", xp: 75, target: 800, progress: (f) => f.bestScore },
  { id: "rounds-50", name: "Regular", description: "Score in 50 rounds.", xp: 40, target: 50, progress: (f) => f.rounds },
  { id: "rounds-250", name: "Old hand", description: "Score in 250 rounds.", xp: 100, target: 250, progress: (f) => f.rounds },
  { id: "streak-3", name: "Three in a row", description: "Play on three days running.", xp: 15, target: 3, progress: (f) => f.longestStreak },
  { id: "streak-14", name: "Fortnight", description: "Play on fourteen days running.", xp: 60, target: 14, progress: (f) => f.longestStreak },
  { id: "quick-draw", name: "Quick draw", description: "Reach a typical reaction of 260 ms in Reaction Speed.", xp: 30, target: 1, progress: (f) => (f.fastestReaction !== null && f.fastestReaction <= 260 ? 1 : 0) },
  { id: "daily-one", name: "On the day", description: "Score in a daily challenge.", xp: 10, target: 1, progress: (f) => f.dailies },
  { id: "daily-ten", name: "Daily habit", description: "Score in ten daily challenges.", xp: 50, target: 10, progress: (f) => f.dailies },
  { id: "weekly-one", name: "The big one", description: "Score in a weekly challenge.", xp: 25, target: 1, progress: (f) => f.weeklies },
];

/** Earned by these facts, whether or not already awarded. */
export const earned = (facts: PlayerFacts) => achievements.filter((a) => a.progress(facts) >= a.target).map((a) => a.id);
