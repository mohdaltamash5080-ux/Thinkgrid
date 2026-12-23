import { existsSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { checkAuthoredCase } from "@/games/logic-detective/authored";
import { problemWith } from "@/lib/ai/checks";
import { callGemini, DEFAULT_BASE_URL, DEFAULT_MODEL, type GeminiConfig, type GeminiRequest } from "@/lib/ai/protocol";
import { explainRequest, logicCasesRequest } from "@/lib/ai/tasks";

/**
 * Checks your key and model against the real Gemini, with the same requests and
 * checks the site uses. Makes three requests, which count toward your quota or bill.
 */
let config: GeminiConfig;
const ask = <T>(request: GeminiRequest<T>) => callGemini(config, request);

beforeAll(() => {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("Put GEMINI_API_KEY in .env.local first.");
  config = { apiKey, model: process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL, baseUrl: DEFAULT_BASE_URL };
});

it.each([1, 5])("writes at least one usable logic case for level %i", async (level) => {
  const { cases } = await ask(logicCasesRequest(level, 6));
  const results = cases.map((draft) => checkAuthoredCase(draft, level));
  const kept = results.filter((r) => r.ok).length;
  console.log(`Level ${level}: ${kept} of ${cases.length} cases passed.`, results.flatMap((r) => (r.ok ? [] : [r.reason])));
  expect(kept, "If this keeps failing, try a stronger GEMINI_MODEL. Players are never affected.").toBeGreaterThan(0);
});

it("writes an explanation that passes the checks", async () => {
  const facts =
    "Puzzle: find what fills the gap in this sequence: 4, 8, [gap], 32, 64, 128.\nRule: Each number is 2 times the one before.\nCorrect answer: 16\nThe player chose: 12\nWhat goes wrong: With 12 in the gap the steps would be +4, +4, +20, +32, +64. They should be +4, +8, +16, +32, +64.";
  const { explanation } = await ask(explainRequest(facts));
  console.log(explanation);
  expect(problemWith(explanation, facts, 800)).toBeNull();
});
