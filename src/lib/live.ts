import type { LiveGameId } from "@/games/partial";

/** What the browser and the live match API say to each other. Rooms are named by their code. */
export const CODE_LENGTH = 6;
/** No 0, O, 1, I or L, so a code survives being read aloud. The database insists on the same set. */
export const CODE_LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const isCode = (value: string) => new RegExp(`^[${CODE_LETTERS}]{${CODE_LENGTH}}$`).test(value);
/** Whatever was typed or pasted, including a whole link. */
export function readCode(text: string): string {
  const last = text.trim().replace(/[/?#]+$/, "").split("/").pop() ?? "";
  return last.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, CODE_LENGTH);
}

export type MatchResult = "win" | "loss" | "draw" | "forfeit";

interface Person {
  username: string;
  name: string;
  avatar: string;
  isYou: boolean;
  online: boolean;
}
export interface MatchPlayer extends Person {
  score: number;
  answered: number;
  done: boolean;
  result: MatchResult | null;
  ratingBefore: number | null;
  ratingAfter: number | null;
}
export interface MatchState {
  id: string;
  status: "countdown" | "live" | "finished" | "abandoned";
  gameId: LiveGameId;
  level: number;
  isRated: boolean;
  startsAt: number;
  endsAt: number;
  players: MatchPlayer[];
}
export interface RoomState {
  /** Where "something changed" messages for this room are sent. */
  channel: string;
  code: string;
  gameId: LiveGameId;
  level: number;
  isPublic: boolean;
  maxPlayers: number;
  isHost: boolean;
  members: (Person & { isHost: boolean })[];
  match: MatchState | null;
}
/** The server's clock comes with every reply, so all players count down to the same moment. */
export interface RoomReply {
  room: RoomState | null;
  now: number;
}

export interface Lobby {
  current: string | null;
  invitations: { code: string; gameId: LiveGameId; level: number; from: string }[];
  open: { code: string; gameId: LiveGameId; level: number; host: string; players: number; maxPlayers: number }[];
  ratings: { gameId: LiveGameId; rating: number; wins: number; losses: number; draws: number }[];
  history: {
    id: string;
    gameId: LiveGameId;
    level: number;
    finishedAt: string;
    result: MatchResult;
    score: number;
    change: number | null;
    others: { name: string; score: number }[];
  }[];
}

export const isRunning = (match: MatchState | null): match is MatchState => match?.status === "countdown" || match?.status === "live";
