import type { z } from "zod";

/**
 * The Gemini Interactions API, as documented in November 2026 at
 * https://ai.google.dev/gemini-api/docs/migrate-to-interactions
 * No SDK: this is one request, and plain fetch keeps it easy to test.
 */
export interface GeminiConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
}

export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com";

export interface GeminiRequest<T> {
  prompt: string;
  /** What Gemini is asked to return. */
  jsonSchema: object;
  /** What we accept. Asking for a shape does not guarantee it. */
  accept: z.ZodType<T>;
  timeoutMs: number;
}

/** Finds the model's text in a reply, whatever other steps came with it. */
export function replyText(reply: unknown): string | null {
  if (typeof reply !== "object" || reply === null || !("steps" in reply) || !Array.isArray(reply.steps)) return null;
  const outputs = reply.steps.filter((step) => step?.type === "model_output" && Array.isArray(step.content));
  const text = outputs.at(-1)?.content.map((part: { text?: unknown }) => (typeof part?.text === "string" ? part.text : "")).join("");
  return text || null;
}

/** Throws a short reason on any failure. Never includes the key or the prompt. */
export async function callGemini<T>(config: GeminiConfig, request: GeminiRequest<T>): Promise<T> {
  const response = await fetch(`${config.baseUrl}/v1beta/interactions`, {
    method: "POST",
    // In a header, because addresses end up in logs.
    headers: { "Content-Type": "application/json", "x-goog-api-key": config.apiKey },
    body: JSON.stringify({
      model: config.model,
      input: request.prompt,
      response_format: { type: "text", mime_type: "application/json", schema: request.jsonSchema },
      // Google keeps interactions by default. We have no use for that.
      store: false,
    }),
    signal: AbortSignal.timeout(request.timeoutMs),
    cache: "no-store",
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: { message?: unknown } } | null;
    const detail = typeof body?.error?.message === "string" ? `: ${body.error.message.replaceAll(config.apiKey, "[key]").slice(0, 200)}` : "";
    throw new Error(`Gemini answered ${response.status}${detail}`);
  }
  const text = replyText(await response.json());
  if (!text) throw new Error("Gemini sent no text");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("Gemini sent something that isn't JSON");
  }
  const result = request.accept.safeParse(json);
  if (!result.success) throw new Error(`Gemini's reply has the wrong shape at ${result.error.issues[0]?.path.join(".") || "the top"}`);
  return result.data;
}
