"use client";

import { useEffect } from "react";
import { engineLoaders } from "@/games/loaders";
import { screenLoaders } from "@/components/play/game-screens";

const isApp = () => matchMedia("(display-mode: standalone)").matches;

/** Fetches all eight games, then asks the service worker to keep every file that took. */
export async function saveForOffline(): Promise<boolean> {
  if (!("serviceWorker" in navigator)) return false;
  await Promise.all([...Object.values(engineLoaders), ...Object.values(screenLoaders)].map((load) => load()));
  const { active } = await navigator.serviceWorker.ready;
  const urls = performance.getEntriesByType("resource").map(({ name }) => name).filter((name) => name.includes("/_next/static/"));
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => resolve(true);
    active?.postMessage({ type: "keep", urls }, [port2]);
  });
}

/** Registers the service worker. The installed app also keeps the games up to date for offline play. */
export function OfflineKit() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js").catch((error: unknown) => console.warn("Offline play is off", error));
    const save = () => void saveForOffline().catch(() => {});
    window.addEventListener("appinstalled", save);
    // Well after the page has settled, so it never competes with what the player is doing.
    const timer = isApp() ? setTimeout(save, 4000) : undefined;
    return () => {
      window.removeEventListener("appinstalled", save);
      clearTimeout(timer);
    };
  }, []);
  return null;
}
