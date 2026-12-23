"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/** Keeps the header, so someone can still sign out or go and play. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">This page didn&apos;t load</h1>
      <p className="mt-3 max-w-[60ch] text-muted-foreground">Your saved progress is safe. Load the page again in a moment.</p>
      <Button className="mt-6" onClick={reset}>
        Load again
      </Button>
    </>
  );
}
