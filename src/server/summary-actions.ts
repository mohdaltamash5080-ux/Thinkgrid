"use server";

import { revalidatePath } from "next/cache";
import { isRange } from "@/lib/performance";
import { writeGeminiSummary } from "./analytics";
import { requireUserId } from "./session";

export async function requestSummary(_: { message?: string }, form: FormData): Promise<{ message?: string }> {
  await requireUserId();
  const range = form.get("range");
  if (!isRange(range)) return { message: "Reload the page and try again." };
  let outcome;
  try {
    outcome = await writeGeminiSummary(range);
  } catch (error) {
    console.error("Summary failed", error instanceof Error ? error.message : error);
    outcome = "failed" as const;
  }
  if (outcome === "limit") return { message: "That's enough summaries for today. You can ask again tomorrow." };
  if (outcome === "failed") return { message: "Gemini didn't come back with something we could check, so this is still our own summary." };
  revalidatePath("/analytics");
  return {};
}
