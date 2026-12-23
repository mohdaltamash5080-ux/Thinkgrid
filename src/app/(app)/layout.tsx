import type { ReactNode } from "react";
import { AppHeader } from "@/components/layout/app-header";
import { getUserId } from "@/server/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const signedIn = (await getUserId()) !== null;
  return (
    <>
      <AppHeader signedIn={signedIn} />
      <main id="main" className="mx-auto max-w-6xl px-5 py-10 sm:px-8 md:py-14">
        {children}
      </main>
    </>
  );
}
