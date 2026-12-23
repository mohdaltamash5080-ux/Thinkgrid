import Link from "next/link";

interface ChipLinksProps {
  label: string;
  items: readonly { label: string; href: string; current: boolean }[];
}

/** Filters that live in the address, so a view can be bookmarked and works without JavaScript. */
export function ChipLinks({ label, items }: ChipLinksProps) {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              scroll={false}
              aria-current={item.current ? "true" : undefined}
              className="flex h-11 items-center rounded-control bg-tile px-3.5 text-[0.9375rem] hover:bg-tile-hover aria-[current]:bg-primary aria-[current]:text-primary-foreground"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
