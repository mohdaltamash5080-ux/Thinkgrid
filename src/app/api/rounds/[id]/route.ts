import { respond } from "@/server/round-http";
import { finishSchema, roundIdSchema } from "@/server/round-schemas";
import { finishRound, RoundError } from "@/server/rounds";

/** Takes the player's moves, scores them and saves the result. */
export async function POST(request: Request, { params }: RouteContext<"/api/rounds/[id]">) {
  const { id } = await params;
  return respond(request, finishSchema, (userId, { moves }) => {
    if (!roundIdSchema.safeParse(id).success) throw new RoundError("bad_request", "That round doesn't exist.");
    return finishRound(userId, id, moves);
  });
}
