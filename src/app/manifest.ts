import type { MetadataRoute } from "next";
import { features, site } from "@/config/site";

/** Lets phones and computers install the site as an app. */
export default function manifest(): MetadataRoute.Manifest {
  const shortcut = (name: string, url: string) => ({ name, url, icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] });
  return {
    id: "/",
    name: site.name,
    short_name: site.name,
    description: site.description,
    // Works signed in or out, so the app never opens on a sign-in form.
    start_url: "/games",
    scope: "/",
    display: "standalone",
    background_color: "#09090b",
    theme_color: "#09090b",
    categories: ["games", "education"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: features.accounts ? [shortcut("Daily challenge", "/challenges/daily"), shortcut("Live matches", "/live")] : [],
  };
}
