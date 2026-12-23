import { changeRoom, declineInvitation, invite, joinRoom, leaveRoom, startMatch, syncRoom } from "@/server/live";
import { respond } from "@/server/round-http";
import { codeSchema, roomActionSchema } from "@/server/round-schemas";
import { RoundError } from "@/server/rounds";

/** Everything a player can do in a room. Each reply is the room as it now stands. */
export async function POST(request: Request, { params }: RouteContext<"/api/live/[code]">) {
  const { code } = await params;
  return respond(request, roomActionSchema, (userId, body) => {
    if (!codeSchema.safeParse(code).success) throw new RoundError("room_missing", "That isn't a room code.");
    switch (body.action) {
      case "sync": return syncRoom(userId, code);
      case "join": return joinRoom(userId, code);
      case "leave": return leaveRoom(userId, code);
      case "start": return startMatch(userId, code);
      case "decline": return declineInvitation(userId, code);
      case "change": return changeRoom(userId, code, body.gameId, body.level);
      case "invite": return invite(userId, code, body.username);
    }
  });
}
