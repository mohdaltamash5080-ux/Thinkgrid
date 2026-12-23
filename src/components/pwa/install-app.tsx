"use client";

import { Download } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { saveForOffline } from "./offline-kit";

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// The browser offers this once, often before the button is on the page, so it is caught here.
let offer: InstallPrompt | null = null;
let installed = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    offer = event as InstallPrompt;
    tell();
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    installed = true;
    tell();
  });
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

type Way = "unknown" | "installed" | "button" | "ios" | "android" | "desktop";

function findWay(): Way {
  if (installed || matchMedia("(display-mode: standalone)").matches) return "installed";
  if (offer) return "button";
  const { userAgent, platform, maxTouchPoints } = navigator;
  // iPads say they are Macs, but Macs have no touch screen.
  if (/iPhone|iPad|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1)) return "ios";
  return /Android/.test(userAgent) ? "android" : "desktop";
}

const steps: Record<Exclude<Way, "unknown" | "installed" | "button">, readonly string[]> = {
  ios: ["Open this page in Safari.", "Tap the Share button.", "Choose Add to Home Screen, then Add."],
  android: ["Open this page in Chrome.", "Tap the three dots in the corner.", "Choose Install app or Add to Home screen."],
  desktop: ["Open this page in Chrome or Edge.", "Click the install icon at the right of the address bar.", "Choose Install."],
};

export function InstallApp({ className }: { className?: string }) {
  const way = useSyncExternalStore<Way>(subscribe, findWay, () => "unknown");
  const [offline, setOffline] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  const install = async () => {
    const prompt = offer;
    if (!prompt) return;
    await prompt.prompt();
    // An offer can be used only once, whatever the answer.
    await prompt.userChoice;
    offer = null;
    tell();
  };

  const save = async () => {
    setOffline("saving");
    try {
      setOffline((await saveForOffline()) ? "saved" : "failed");
    } catch {
      setOffline("failed");
    }
  };

  return (
    <section id="app" aria-labelledby="app-title" className={cn("scroll-mt-20", className)}>
      <h2 id="app-title" className="text-xl font-semibold">
        Get the app
      </h2>
      {way === "installed" ? (
        <>
          <p className="mt-2 max-w-[56ch] leading-relaxed text-muted-foreground">
            ThinkGrid is installed. All eight games also work without a connection, though those rounds aren&apos;t saved.
          </p>
          <Button variant="outline" className="mt-5" disabled={offline === "saving"} onClick={() => void save()}>
            {offline === "saving" ? "Saving the games" : "Save games for offline"}
          </Button>
        </>
      ) : (
        <>
          <p className="mt-2 max-w-[56ch] leading-relaxed text-muted-foreground">
            Put ThinkGrid on your home screen or desktop. It opens in its own window, fills the screen while you play, and keeps
            the games for when you&apos;re offline. It&apos;s free and there&apos;s no app store involved.
          </p>
          {way === "button" && (
            <Button className="mt-5" onClick={() => void install()}>
              <Download aria-hidden /> Install ThinkGrid
            </Button>
          )}
          {way !== "button" && way !== "unknown" && (
            <ol className="mt-4 list-decimal space-y-1.5 pl-5 leading-relaxed marker:text-muted-foreground">
              {steps[way].map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
        </>
      )}
      <p role="status" className="mt-3 text-[0.9375rem] text-muted-foreground empty:hidden">
        {offline === "saved" && "Saved. You can play these without a connection."}
        {offline === "failed" && "The games couldn't be saved. Check your connection and try again."}
      </p>
    </section>
  );
}
