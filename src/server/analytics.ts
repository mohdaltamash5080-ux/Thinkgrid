import "server-only";

import { cache } from "react";
import { utcDayKey } from "@/games/pattern-iq/engine";
import { suggestLevel } from "@/lib/adaptive";
import { problemWith } from "@/lib/ai/checks";
import { summaryRequest } from "@/lib/ai/tasks";
import { buildReport, periodsFor, type RangeId, ranges } from "@/lib/performance";
import { factsAsText, gatherFacts, type SummaryText, writeSummary } from "@/lib/summary";
import { askGemini } from "./gemini";
import { allow } from "./rate-limit";
import { getRecentForm } from "./records";
import { requireUserId } from "./session";
import { createAdminClient, createUserClient } from "./supabase";

const load = cache(async (range: RangeId) => {
  const userId = await requireUserId();
  const today = utcDayKey(new Date());
  const periods = periodsFor(range, today);
  const [performance, form] = await Promise.all([
    (await createUserClient()).rpc("get_performance", { p_unit: ranges[range].unit, p_from: periods[0]! }),
    getRecentForm(),
  ]);
  if (performance.error) throw new Error(`Could not read performance: ${performance.error.message}`);
  const rows = performance.data;
  return { userId, today, rows, form, facts: gatherFacts(rows, form, periods) };
});

export type ShownSummary = SummaryText & { source: "thinkgrid" | "gemini" };

export async function getAnalytics(range: RangeId) {
  const { userId, today, rows, form, facts } = await load(range);
  const { data: kept, error } = await createAdminClient()
    .from("ai_summaries")
    .select("content")
    .eq("user_id", userId)
    .eq("day", today)
    .eq("range", range)
    .maybeSingle();
  if (error) console.error("Saved summary was not read", error.message);
  const own = writeSummary(facts, form, ranges[range].label);
  const summary: ShownSummary | null = kept ? { ...(kept.content as SummaryText), source: "gemini" } : own && { ...own, source: "thinkgrid" };
  return { report: buildReport(range, today, rows), summary };
}

export type SummaryOutcome = "written" | "limit" | "failed";

/** Has Gemini write today's summary for one range. Until it succeeds, the built-in one stays on the page. */
export async function writeGeminiSummary(range: RangeId): Promise<SummaryOutcome> {
  const { userId, today, form, facts } = await load(range);
  if (facts.length === 0) return "failed";
  if (!(await allow({ action: "summary", max: 6, windowSeconds: 86_400 }, userId))) return "limit";

  const text = factsAsText(facts, ranges[range].label);
  const reply = await askGemini("summary", summaryRequest(text, facts.map((f) => f.game.id)));
  if (!reply) return "failed";
  const problem = problemWith(reply.summary, text, 900) ?? problemWith(reply.reason, text, 240);
  if (problem) {
    console.warn(`Gemini summary dropped: ${problem}`);
    return "failed";
  }
  const content: SummaryText = {
    summary: reply.summary.trim(),
    // Gemini may choose the game. The level always comes from the difficulty rule.
    recommendation: { gameId: reply.gameId, level: suggestLevel(form[reply.gameId] ?? []).level, reason: reply.reason.trim() },
  };
  const { error } = await createAdminClient()
    .from("ai_summaries")
    .upsert({ user_id: userId, day: today, range, content }, { onConflict: "user_id,day,range", ignoreDuplicates: true });
  if (error) throw new Error(`Could not keep the summary: ${error.message}`);
  return "written";
}
