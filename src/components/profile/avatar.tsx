import { avatarKeys } from "@/config/avatars";
import { cn } from "@/lib/utils";

const colours = ["fill-primary", "fill-signal", "fill-amber"] as const;

/** Rows of a 3 by 3 tile picture, each mirrored left to right. */
const patterns = ["#.# ### .#.", "### #.# ###", ".#. ### ###", "### .#. ###", ".#. #.# #.#", "#.# .#. #.#", "### ### .#.", "#.# ### #.#", ".#. ### .#.", "### #.# .#.", "#.# #.# ###", ".#. #.# ###"];

/** A small tile picture, one for each key. Its size comes only from `className`. */
export function Avatar({ avatarKey, className }: { avatarKey: string; className?: string }) {
  const index = Math.max(0, avatarKeys.indexOf(avatarKey as (typeof avatarKeys)[number]));
  const tiles = [...patterns[index]!.replaceAll(" ", "")];
  return (
    <svg aria-hidden data-avatar viewBox="0 0 34 34" className={cn("size-9 shrink-0 rounded-tile bg-tile", className)}>
      {tiles.map((tile, i) =>
        tile === "#" ? <rect key={i} x={5 + (i % 3) * 8.5} y={5 + Math.floor(i / 3) * 8.5} width="7" height="7" rx="1" className={colours[index % 3]} /> : null,
      )}
    </svg>
  );
}
