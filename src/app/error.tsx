"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-5">
      <h1 className="text-3xl font-semibold tracking-tight">This page stopped working</h1>
      <p className="mt-3 text-muted-foreground">Load it again. If it keeps happening, wait a minute and come back.</p>
      <Button className="mt-6 self-start" onClick={reset}>
        Load again
      </Button>
    </main>
  );
}
