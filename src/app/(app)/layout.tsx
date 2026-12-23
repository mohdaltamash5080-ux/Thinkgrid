import type { ReactNode } from "react";
import { AppHeader } from "@/components/layout/app-header";
import { TabBar } from "@/components/layout/tab-bar";
import { getUserId } from "@/server/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const signedIn = (await getUserId()) !== null;
  return (
    <>
      <AppHeader signedIn={signedIn} />
      <main id="main" className="safe-x mx-auto max-w-6xl py-8 md:py-14">
        {children}
      </main>
      <TabBar signedIn={signedIn} />
    </>
  );
}
