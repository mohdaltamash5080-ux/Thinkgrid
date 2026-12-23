import { createRoom } from "@/server/live";
import { respond } from "@/server/round-http";
import { createRoomSchema } from "@/server/round-schemas";

/** Opens a room and returns its code. */
export const POST = (request: Request) => respond(request, createRoomSchema, createRoom);
