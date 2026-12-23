import type { Metadata } from "next";
import { OfflineGames } from "@/components/pwa/offline-games";

export const metadata: Metadata = { title: "Offline", robots: { index: false } };

/** Prerendered and kept by the service worker, which shows it when a page can't be reached. */
export default function OfflinePage() {
  return <OfflineGames />;
}
