import { games } from "@/config/games";
import { isLiveGame, type LiveGameId } from "@/games/partial";

const choices = games.filter((game) => isLiveGame(game.id));

export function GamePicker({ game, onGame }: { game: LiveGameId; onGame(game: LiveGameId): void }) {
  return (
    <div>
      <label htmlFor="live-game" className="text-[0.9375rem] font-medium">
        Game
      </label>
      <select
        id="live-game"
        value={game}
        onChange={(event) => isLiveGame(event.target.value) && onGame(event.target.value)}
        className="mt-2 block h-12 w-full rounded-control border border-muted-foreground/50 bg-surface px-3 text-base"
      >
        {choices.map(({ id, name, length }) => (
          <option key={id} value={id}>
            {name} ({length})
          </option>
        ))}
      </select>
    </div>
  );
}
