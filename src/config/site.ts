// On Vercel the production address is known without any setup. A custom address still wins.
const address =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const site = {
  name: "ThinkGrid",
  tagline: "Think. Solve. Evolve.",
  description:
    "Short games for memory, logic, arithmetic and reaction time. Play a round of Memory Matrix or solve today's puzzle.",
  url: address.replace(/\/+$/, ""),
} as const;

export const navLinks = [
  { href: "#games", label: "Games" },
  { href: "#today", label: "Today's puzzle" },
  { href: "#next", label: "What's next" },
] as const;

export const features = {
  /** Sign-in exists only when Supabase is configured. */
  accounts: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
  google: process.env.NEXT_PUBLIC_AUTH_GOOGLE === "true",
} as const;
