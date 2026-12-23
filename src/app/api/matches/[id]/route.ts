import { finishMatch, matchPuzzle, reportProgress } from "@/server/live";
import { respond } from "@/server/round-http";
import { matchActionSchema, roundIdSchema } from "@/server/round-schemas";
import { RoundError } from "@/server/rounds";

/** Collects the shared puzzle, locks in answers as they are given, and ends the round. */
export async function POST(request: Request, { params }: RouteContext<"/api/matches/[id]">) {
  const { id } = await params;
  return respond(request, matchActionSchema, (userId, body) => {
    if (!roundIdSchema.safeParse(id).success) throw new RoundError("bad_request", "That match doesn't exist.");
    switch (body.action) {
      case "puzzle": return matchPuzzle(userId, id);
      case "progress": return reportProgress(userId, body.code, id, body.moves);
      case "finish": return finishMatch(userId, body.code, id, body.moves);
    }
  });
}
