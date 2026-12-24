import type { MetadataRoute } from "next";
import { games } from "@/config/games";
import { features, site } from "@/config/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["", "/games", ...games.map((game) => `/play/${game.id}`), ...(features.accounts ? ["/leaderboard", "/challenges/daily", "/challenges/weekly", "/live"] : [])];
  return paths.map((path) => ({ url: `${site.url}${path}` }));
}
