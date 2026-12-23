import { explainMistake } from "@/server/explanations";
import { respond } from "@/server/round-http";
import { explainSchema, roundIdSchema } from "@/server/round-schemas";
import { RoundError } from "@/server/rounds";

/** Returns a second explanation of one wrong answer in a finished round. */
export async function POST(request: Request, { params }: RouteContext<"/api/rounds/[id]/explain">) {
  const { id } = await params;
  return respond(request, explainSchema, (userId, { question }) => {
    if (!roundIdSchema.safeParse(id).success) throw new RoundError("bad_request", "That round doesn't exist.");
    return explainMistake(userId, id, question);
  });
}
