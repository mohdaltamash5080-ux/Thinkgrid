import { MAX_DIFFICULTY } from "@/games/core/engine";
import { cn } from "@/lib/utils";

export function LevelPicker({ level, onLevel, compact = false }: { level: number; onLevel(level: number): void; compact?: boolean }) {
  return (
    <fieldset>
      <legend className={compact ? "text-[0.9375rem] font-medium" : "text-lg font-semibold"}>Level</legend>
      <div className={cn("grid grid-cols-4 gap-2", compact ? "mt-2" : "mt-3 lg:mt-4")}>
        {Array.from({ length: MAX_DIFFICULTY }, (_, i) => i + 1).map((n) => (
          <label
            key={n}
            className={cn(
              "flex h-12 cursor-pointer items-center justify-center rounded-tile bg-tile text-lg font-medium tabular-nums hover:bg-tile-hover has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary",
              !compact && "lg:aspect-square lg:h-auto",
            )}
          >
            <input type="radio" name="level" value={n} checked={n === level} onChange={() => onLevel(n)} className="sr-only" />
            {n}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
