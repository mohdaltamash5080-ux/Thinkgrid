import type { Demand, GameInfo, Skill } from "@/config/games";

export interface GameFilter {
  text: string;
  skill: Skill | null;
  demand: Demand | null;
}

/** Every word typed has to appear somewhere in the game's name, description or skill. */
export function filterGames(games: readonly GameInfo[], { text, skill, demand }: GameFilter): GameInfo[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return games.filter((game) => {
    const haystack = `${game.name} ${game.description} ${game.skill}`.toLowerCase();
    return (!skill || game.skill === skill) && (!demand || game.demand === demand) && words.every((w) => haystack.includes(w));
  });
}
