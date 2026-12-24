import "server-only";

import { NextResponse } from "next/server";
import type { z } from "zod";
import type { RoundErrorBody, RoundErrorCode } from "@/lib/round-api";
import { RoundError } from "./rounds";
import { getUserId } from "./session";

const MAX_BODY_BYTES = 32_000;

const statuses: Record<RoundErrorCode, number> = {
  signed_out: 401,
  too_many: 429,
  bad_request: 400,
  closed: 409,
  already_played: 409,
  implausible: 422,
  unavailable: 503,
  no_explanation: 503,
  room_missing: 404,
  room_full: 409,
  not_host: 403,
  not_enough: 409,
  not_ready: 425,
};

async function readBody<T extends z.ZodType>(request: Request, schema: T): Promise<z.output<T>> {
  // Requiring JSON means another site cannot send this from a plain form.
  const isJson = request.headers.get("content-type")?.startsWith("application/json");
  const small = Number(request.headers.get("content-length") ?? 0) <= MAX_BODY_BYTES;
  const text = isJson && small ? await request.text() : "";
  let body: unknown;
  try {
    body = text.length <= MAX_BODY_BYTES ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }
  const result = schema.safeParse(body);
  if (!result.success) throw new RoundError("bad_request", "That request isn't valid.");
  return result.data;
}

/** The shared shell of every endpoint: who is asking, what they sent, and one shape for errors. */
export async function respond<T extends z.ZodType>(
  request: Request,
  schema: T,
  work: (userId: string, body: z.output<T>) => Promise<unknown>,
): Promise<NextResponse> {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const userId = await getUserId();
    if (!userId) throw new RoundError("signed_out", "You've been signed out.");
    return NextResponse.json(await work(userId, await readBody(request, schema)), { headers });
  } catch (error) {
    const known = error instanceof RoundError;
    if (!known) console.error("API request failed", error instanceof Error ? error.message : error);
    const { code, message } = known
      ? error
      : { code: "unavailable" as const, message: "We couldn't reach the server. Try again in a moment." };
    return NextResponse.json({ error: { code, message } } satisfies RoundErrorBody, { status: statuses[code], headers });
  }
}
