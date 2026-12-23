"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/dashboard", label: "Dashboard", account: true },
  { href: "/games", label: "Games", also: "/play" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/analytics", label: "Analytics", account: true },
  { href: "/profile", label: "Profile", also: "/settings", account: true },
];

/** Beside the logo on wide screens, and a row of its own under the header on phones. */
export function AppNav({ signedIn, className }: { signedIn: boolean; className?: string }) {
  const pathname = usePathname();
  const within = (path?: string) => path !== undefined && (pathname === path || pathname.startsWith(`${path}/`));
  return (
    <nav aria-label="Main" className={className}>
      <ul className="flex justify-between gap-1 overflow-x-auto md:justify-start">
        {links
          .filter((link) => signedIn || !link.account)
          .map(({ href, label, also }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={within(href) || within(also) ? "page" : undefined}
                className="flex h-11 items-center px-1.5 text-sm text-muted-foreground hover:text-foreground aria-[current]:font-medium aria-[current]:text-foreground aria-[current]:shadow-[inset_0_-2px_var(--primary)] md:h-16 md:px-3 md:text-[0.9375rem]"
              >
                {label}
              </Link>
            </li>
          ))}
      </ul>
    </nav>
  );
}
