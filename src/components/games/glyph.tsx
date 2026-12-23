import type { Colour, Glyph as GlyphData, Shape } from "@/games/pattern-iq/engine";
import { cn } from "@/lib/utils";

const fills: Record<Colour, string> = { violet: "fill-primary", cyan: "fill-signal", amber: "fill-amber" };

const shapes: Record<Shape, React.ReactNode> = {
  circle: <circle cx="12" cy="12" r="9" />,
  square: <rect x="4" y="4" width="16" height="16" rx="1.5" />,
  triangle: <path d="M12 3.5 21.5 20h-19Z" />,
  diamond: <path d="m12 2 9 10-9 10-9-10Z" />,
};

export function Glyph({ glyph, className }: { glyph: GlyphData; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" role="img" aria-label={`${glyph.colour} ${glyph.shape}`} className={cn("size-7", fills[glyph.colour], className)}>
      {shapes[glyph.shape]}
    </svg>
  );
}
