import { allWorlds, assembleCase, type Clue, type LogicCase, peopleFor, withoutSpares } from "./engine";

/**
 * A case written by something we don't trust, such as a language model. It is
 * data, never prose: the sentences the player reads are built here from checked
 * names, and the answer comes from the solver, not from the author.
 */
export interface AuthoredClue {
  type: "person_room" | "person_item" | "item_room" | "either_room" | "either_item";
  person?: string;
  otherPerson?: string;
  room?: string;
  item?: string;
  /** False for "was not" and "did not have". Ignored by the either types. */
  isTrue?: boolean;
}
export interface AuthoredCase {
  place: string;
  people: readonly string[];
  rooms: readonly string[];
  items: readonly string[];
  clues: readonly AuthoredClue[];
  askAbout: string;
}

export type CheckedCase = { ok: true; case: LogicCase } | { ok: false; reason: string };

const phrase = /^[\p{L}][\p{L}\p{N}' -]{1,27}$/u;
const personName = /^\p{Lu}[\p{L}'-]{1,13}$/u;
const tidy = (value: string) => value.trim().replace(/\s+/g, " ").replace(/^(the|a|an) /i, "");

class Rejected extends Error {}

function names(label: string, values: readonly string[], n: number, pattern: RegExp): string[] {
  const clean = values.map(tidy);
  if (clean.length !== n) throw new Rejected(`expected ${n} ${label}, got ${clean.length}`);
  if (new Set(clean.map((v) => v.toLowerCase())).size !== n) throw new Rejected(`repeated ${label}`);
  const odd = clean.find((v) => !pattern.test(v));
  if (odd !== undefined) throw new Rejected(`unusable ${label} name`);
  return clean;
}

/** Accepts a case only if its clues leave exactly one arrangement and don't hand over the answer. */
export function checkAuthoredCase(draft: AuthoredCase, level: number): CheckedCase {
  try {
    const n = peopleFor(level);
    const people = names("people", draft.people, n, personName);
    const rooms = names("rooms", draft.rooms, n, phrase).map((v) => v.toLowerCase());
    const items = names("items", draft.items, n, phrase).map((v) => v.toLowerCase());
    const place = tidy(draft.place);
    if (!phrase.test(place)) throw new Rejected("unusable place name");

    const find = (label: string, list: readonly string[], value: string | undefined) => {
      const index = list.findIndex((entry) => entry.toLowerCase() === tidy(value ?? "").toLowerCase());
      if (index < 0) throw new Rejected(`a clue names an unknown ${label}`);
      return index;
    };
    const askItem = find("item", items, draft.askAbout);

    const clues = draft.clues.map((clue): Clue & { fact?: [number, number] } => {
      const is = clue.isTrue !== false;
      switch (clue.type) {
        case "person_room": {
          const [p, r] = [find("person", people, clue.person), find("room", rooms, clue.room)];
          return { text: `${people[p]} was ${is ? "" : "not "}in the ${rooms[r]}.`, holds: (w) => (w.room[p] === r) === is, direct: is };
        }
        case "person_item": {
          const [p, i] = [find("person", people, clue.person), find("item", items, clue.item)];
          return {
            text: `${people[p]} ${is ? "had" : "did not have"} the ${items[i]}.`,
            holds: (w) => (w.item[p] === i) === is,
            direct: is,
            ...(is && { fact: [p, i] as [number, number] }),
          };
        }
        case "item_room": {
          const [i, r] = [find("item", items, clue.item), find("room", rooms, clue.room)];
          return { text: `The ${items[i]} was ${is ? "" : "not "}in the ${rooms[r]}.`, holds: (w) => (w.room[w.item.indexOf(i)] === r) === is, direct: false };
        }
        case "either_room":
        case "either_item": {
          const [a, b] = [find("person", people, clue.person), find("person", people, clue.otherPerson)];
          if (a === b) throw new Rejected("an either clue names one person twice");
          if (clue.type === "either_room") {
            const r = find("room", rooms, clue.room);
            return { text: `Either ${people[a]} or ${people[b]} was in the ${rooms[r]}.`, holds: (w) => w.room[a] === r || w.room[b] === r, direct: false };
          }
          const i = find("item", items, clue.item);
          return { text: `Either ${people[a]} or ${people[b]} had the ${items[i]}.`, holds: (w) => w.item[a] === i || w.item[b] === i, direct: false };
        }
      }
    });
    if (clues.length > n * 5) throw new Rejected("too many clues");
    if (clues.some((clue) => clue.fact?.[1] === askItem)) throw new Rejected("a clue states the answer");
    if (clues.filter((clue) => clue.direct).length > 2) throw new Rejected("too many plain facts");

    const possible = allWorlds(n).filter((world) => clues.every((clue) => clue.holds(world)));
    if (possible.length === 0) throw new Rejected("the clues contradict each other");
    if (possible.length > 1) throw new Rejected("the clues leave more than one answer");

    const needed = withoutSpares(clues, n);
    if (needed.length < n) throw new Rejected("too easy");
    return { ok: true, case: { ...assembleCase({ place: `the ${place}`, people, rooms, items, askItem, truth: possible[0]!, clues: needed }), source: "gemini" } };
  } catch (error) {
    if (error instanceof Rejected) return { ok: false, reason: error.message };
    throw error;
  }
}
