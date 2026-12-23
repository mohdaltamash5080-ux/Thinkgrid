import "server-only";

import { callGemini, DEFAULT_BASE_URL, DEFAULT_MODEL, type GeminiRequest } from "@/lib/ai/protocol";
import { allow } from "./rate-limit";

const DEFAULT_DAILY_LIMIT = 200;

export const geminiModel = () => process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;

/** Whether Gemini features are offered at all. Everything works without them. */
export const geminiEnabled = () => Boolean(process.env.GEMINI_API_KEY?.trim());

/**
 * Asks Gemini, or returns null. Callers always have something else to show, so
 * a missing key, a spent budget, a timeout and a bad reply all look the same to them.
 */
export async function askGemini<T>(purpose: string, request: GeminiRequest<T>): Promise<T | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  try {
    const max = Number(process.env.GEMINI_DAILY_LIMIT || DEFAULT_DAILY_LIMIT);
    // One budget for the whole site, so a busy day cannot become a surprise bill.
    if (!(await allow({ action: "gemini", max, windowSeconds: 86_400 }, "everyone"))) {
      console.warn(`Gemini budget of ${max} requests is used up for today`);
      return null;
    }
    return await callGemini({ apiKey, model: geminiModel(), baseUrl: process.env.GEMINI_BASE_URL || DEFAULT_BASE_URL }, request);
  } catch (error) {
    console.error(`Gemini ${purpose} failed`, error instanceof Error ? error.message : error);
    return null;
  }
}
