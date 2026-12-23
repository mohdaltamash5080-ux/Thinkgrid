import { z } from "zod";
import { type GameId, gameIds } from "@/config/games";
import type { AuthoredCase } from "@/games/logic-detective/authored";
import { peopleFor } from "@/games/logic-detective/engine";
import type { GeminiRequest } from "./protocol";

const clueTypes = ["person_room", "person_item", "item_room", "either_room", "either_item"] as const;
const short = z.string().max(60);

export function logicCasesRequest(level: number, count: number): GeminiRequest<{ cases: AuthoredCase[] }> {
  const n = peopleFor(level);
  const text = { type: "string" };
  const list = { type: "array", items: text, minItems: n, maxItems: n };
  return {
    timeoutMs: 45_000,
    prompt: `Write ${count} logic puzzles for a general audience.

In each, ${n} people were at one place. Each person was in a different room and had a different item, so people, rooms and items pair off one to one.

For each puzzle:
1. Choose a place, ${n} first names from different cultures, ${n} rooms or areas in that place, and ${n} everyday objects. Use one to three plain words each, without "the". Vary the settings. Avoid real people, brands, violence, illness and anything unsuitable for children.
2. Privately decide who was where with what.
3. Write ${n + 2} to ${n * 3} clues that are all true of that arrangement and that together leave it as the only possibility. Check this by elimination before you answer.
4. In askAbout, name the item the question is about. No clue may say outright who had it.

Clue types:
- person_room: person and room. isTrue false means "was not in".
- person_item: person and item. isTrue false means "did not have".
- item_room: item and room. isTrue false means "was not in".
- either_room: one of person or otherPerson was in room.
- either_item: one of person or otherPerson had item.
Across person_room and person_item, use at most ${level <= 4 ? 2 : 1} with isTrue true. ${level >= 5 ? "Prefer clues that only work in combination." : "Keep the chain of reasoning short."}
Spell every name in the clues exactly as in the lists.`,
    jsonSchema: {
      type: "object",
      properties: {
        cases: {
          type: "array",
          minItems: 1,
          maxItems: count,
          items: {
            type: "object",
            properties: {
              place: text,
              people: list,
              rooms: list,
              items: list,
              clues: {
                type: "array",
                items: {
                  type: "object",
                  properties: { type: { type: "string", enum: clueTypes }, person: text, otherPerson: text, room: text, item: text, isTrue: { type: "boolean" } },
                  required: ["type"],
                },
              },
              askAbout: text,
            },
            required: ["place", "people", "rooms", "items", "clues", "askAbout"],
          },
        },
      },
      required: ["cases"],
    },
    accept: z.object({
      cases: z
        .array(
          z.object({
            place: short,
            people: z.array(short).max(8),
            rooms: z.array(short).max(8),
            items: z.array(short).max(8),
            clues: z
              .array(
                z.object({
                  type: z.enum(clueTypes),
                  person: short.optional(),
                  otherPerson: short.optional(),
                  room: short.optional(),
                  item: short.optional(),
                  isTrue: z.boolean().optional(),
                }),
              )
              .max(40),
            askAbout: short,
          }),
        )
        .max(count),
    }),
  };
}

const oneText = (key: string) => ({ type: "object", properties: { [key]: { type: "string" } }, required: [key] });

export function explainRequest(facts: string): GeminiRequest<{ explanation: string }> {
  return {
    timeoutMs: 15_000,
    prompt: `A player got a puzzle wrong. Explain the mistake in a different way from the reasoning they have already seen.

${facts}

Write two to four short sentences, at most 80 words, to the player as "you". Say what would tempt someone to that answer, then what gives it away. Rely only on the facts above, which are correct. Use no numbers that are not in them. Plain text, no greeting, no praise.`,
    jsonSchema: oneText("explanation"),
    accept: z.object({ explanation: z.string().max(2000) }),
  };
}

export function summaryRequest(facts: string, choices: readonly GameId[]): GeminiRequest<{ summary: string; gameId: GameId; reason: string }> {
  return {
    timeoutMs: 20_000,
    prompt: `Summarise a player's recent results in a set of puzzle games, then suggest one game to play next.

${facts}

summary: three or four sentences, at most 90 words, to the player as "you". Say what changed and what stands out, including anything that slipped. Be plain and specific.
gameId: one of ${choices.join(", ")}.
reason: one sentence, at most 25 words, on why that game now.
Use no numbers that are not in the facts. Talk only about results in these games. Say nothing about intelligence, health, the brain or ability in general. Plain text, no greeting.`,
    jsonSchema: {
      type: "object",
      properties: { summary: { type: "string" }, gameId: { type: "string", enum: choices }, reason: { type: "string" } },
      required: ["summary", "gameId", "reason"],
    },
    accept: z.object({ summary: z.string().max(3000), gameId: z.enum(gameIds), reason: z.string().max(1000) }),
  };
}
