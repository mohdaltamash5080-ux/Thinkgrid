"use client";

import { Grid2x2, House, Swords, Trophy, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { features } from "@/config/site";

const tabs = (signedIn: boolean) => [
  { href: signedIn ? "/dashboard" : "/", label: "Home", icon: House, within: ["/dashboard", "/challenges", "/analytics"] },
  { href: "/games", label: "Games", icon: Grid2x2, within: ["/games", "/play"] },
  ...(features.accounts ? [{ href: "/live", label: "Live", icon: Swords, within: ["/live"] }] : []),
  { href: "/leaderboard", label: "Ranking", icon: Trophy, within: ["/leaderboard"] },
  ...(signedIn ? [{ href: "/profile", label: "Profile", icon: UserRound, within: ["/profile", "/settings"] }] : []),
];

/** The main navigation on phones, within reach of a thumb. */
export function TabBar({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Tabs"
      data-chrome
      data-tab-bar
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="flex">
        {tabs(signedIn).map(({ href, label, icon: Icon, within }) => (
          <li key={href} className="flex-1">
            <Link
              href={href}
              aria-current={within.some((path) => pathname === path || pathname.startsWith(`${path}/`)) ? "page" : undefined}
              className="flex h-15 flex-col items-center justify-center gap-1 text-xs text-muted-foreground aria-[current]:font-medium aria-[current]:text-foreground aria-[current]:shadow-[inset_0_2px_var(--primary)]"
            >
              <Icon aria-hidden className="size-5" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
