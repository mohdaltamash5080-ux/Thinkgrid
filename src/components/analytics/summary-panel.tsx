"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { findGame, playPath } from "@/config/games";
import type { RangeId } from "@/lib/performance";
import type { ShownSummary } from "@/server/analytics";
import { requestSummary } from "@/server/summary-actions";

export function SummaryPanel({ summary, range, canAskGemini }: { summary: ShownSummary; range: RangeId; canAskGemini: boolean }) {
  const [state, action, busy] = useActionState<{ message?: string }, FormData>(requestSummary, {});
  const { gameId, level, reason } = summary.recommendation;
  const byGemini = summary.source === "gemini";
  return (
    <section aria-labelledby="summary-title" className="mt-8 grid gap-8 rounded-xl border bg-surface p-6 lg:grid-cols-[1fr_20rem] lg:gap-14 lg:p-8">
      <div>
        <h2 id="summary-title" className="text-lg font-semibold">
          Summary
        </h2>
        <p className="mt-3 max-w-[65ch] leading-relaxed">{summary.summary}</p>
        {byGemini && (
          <p className="mt-3 text-sm text-muted-foreground">Written by Gemini today. We checked its figures against yours, but not its opinions.</p>
        )}
        {!byGemini && canAskGemini && (
          <form action={action} className="mt-5">
            <input type="hidden" name="range" value={range} />
            <Button type="submit" variant="outline" disabled={busy}>
              {busy ? "Asking Gemini" : "Have Gemini write it"}
            </Button>
            <p className="mt-2 max-w-[56ch] text-sm text-muted-foreground">
              Sends the totals on this page to Google&apos;s Gemini, without your name or email.
            </p>
            <p role="status" className="mt-1 text-[0.9375rem]">
              {!busy && state.message}
            </p>
          </form>
        )}
      </div>
      <div>
        <h3 className="font-semibold">Try next</h3>
        <p className="mt-3 font-medium">
          {findGame(gameId)?.name}, level {level}
        </p>
        <p className="mt-1 leading-relaxed text-muted-foreground">{reason}</p>
        <Button asChild className="mt-4">
          <Link href={playPath(gameId)}>Play {findGame(gameId)?.name}</Link>
        </Button>
      </div>
    </section>
  );
}
