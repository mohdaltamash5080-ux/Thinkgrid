import { respond } from "@/server/round-http";
import { startSchema } from "@/server/round-schemas";
import { startChallengeRound, startRound } from "@/server/rounds";

/** Starts a practice round, or the one try at a challenge, and returns its puzzle. */
export const POST = (request: Request) =>
  respond(request, startSchema, (userId, body) =>
    "challengeId" in body ? startChallengeRound(userId, body.challengeId) : startRound(userId, body.gameId, body.level));
