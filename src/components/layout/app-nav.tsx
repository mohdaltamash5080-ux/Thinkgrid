"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { features } from "@/config/site";

const links = [
  { href: "/dashboard", label: "Dashboard", account: true },
  { href: "/games", label: "Games", also: "/play" },
  { href: "/live", label: "Live" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/analytics", label: "Analytics", account: true },
  { href: "/profile", label: "Profile", also: "/settings", account: true },
];

/** Beside the logo on wide screens. Phones have the tab bar. */
export function AppNav({ signedIn, className }: { signedIn: boolean; className?: string }) {
  const pathname = usePathname();
  const within = (path?: string) => path !== undefined && (pathname === path || pathname.startsWith(`${path}/`));
  return (
    <nav aria-label="Main" className={className}>
      <ul className="flex gap-1">
        {links
          .filter((link) => (signedIn || !link.account) && (features.accounts || link.href !== "/live"))
          .map(({ href, label, also }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={within(href) || within(also) ? "page" : undefined}
                className="flex h-16 items-center px-2.5 text-[0.9375rem] text-muted-foreground hover:text-foreground aria-[current]:font-medium aria-[current]:text-foreground aria-[current]:shadow-[inset_0_-2px_var(--primary)] lg:px-3"
              >
                {label}
              </Link>
            </li>
          ))}
      </ul>
    </nav>
  );
}
