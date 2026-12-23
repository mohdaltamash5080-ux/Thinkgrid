"use client";

import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { OfflineKit } from "@/components/pwa/offline-kit";
// Listens for the browser's install offer from the first page on.
import "@/components/pwa/install-app";

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" disableTransitionOnChange>
      <LazyMotion features={domAnimation} strict>
        <MotionConfig reducedMotion="user">{children}</MotionConfig>
        <OfflineKit />
      </LazyMotion>
    </ThemeProvider>
  );
}
