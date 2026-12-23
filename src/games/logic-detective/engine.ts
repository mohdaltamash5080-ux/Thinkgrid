import { blend, type Engine, guessAdjusted, partSeed, requireLength, speedBetween } from "../core/engine";
import { createRng, type Rng } from "../core/rng";
import type { AnswerMoves } from "../pattern-iq/round";

const CASES = 4;
export const LOGIC_LIMIT_MS = 8 * 60_000;

const PEOPLE = ["Asha", "Ben", "Chloe", "Dev", "Elena", "Farid", "Grace", "Hugo"] as const;
const SCENES = [
  { place: "the museum", rooms: ["archive", "gallery", "workshop", "cafe", "vault"], items: ["ledger", "lantern", "brass key", "sketchbook", "coin"] },
  { place: "the station", rooms: ["ticket hall", "signal box", "kiosk", "tunnel", "waiting room"], items: ["timetable", "whistle", "umbrella", "suitcase", "torch"] },
  { place: "the lab", rooms: ["greenhouse", "cold store", "library", "office", "attic"], items: ["microscope", "notebook", "flask", "badge", "radio"] },
] as const;

/** For each person, the index of their room and of their item. */
export interface World {
  room: readonly number[];
  item: readonly number[];
}
export interface Clue {
  text: string;
  holds(world: World): boolean;
  /** Clues that name a pairing outright are used sparingly. */
  direct: boolean;
}

export interface LogicCase {
  intro: string;
  clues: readonly string[];
  question: string;
  options: readonly string[];
  answerIndex: number;
  explanation: readonly string[];
  /** Where everyone was and what they had, in the order of `options`. */
  solution: readonly { room: string; item: string }[];
  /** Set when Gemini wrote the setting and clues. */
  source?: "gemini";
}
export type LogicQuestion = Omit<LogicCase, "answerIndex" | "explanation" | "solution">;
export interface LogicRound {
  cases: readonly LogicCase[];
}
export interface LogicPuzzle {
  cases: readonly LogicQuestion[];
}

function permutations(n: number): number[][] {
  if (n === 0) return [[]];
  return permutations(n - 1).flatMap((p) => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)]));
}

const worldsBySize = new Map<number, readonly World[]>();
export function allWorlds(n: number): readonly World[] {
  let worlds = worldsBySize.get(n);
  if (!worlds) {
    const orders = permutations(n);
    worlds = orders.flatMap((room) => orders.map((item) => ({ room, item })));
    worldsBySize.set(n, worlds);
  }
  return worlds;
}

/** Every clue of the kinds we use that is true in this world. */
function trueClues(truth: World, people: readonly string[], rooms: readonly string[], items: readonly string[]): Clue[] {
  const clues: Clue[] = [];
  const n = people.length;
  for (let a = 0; a < n; a++) {
    for (let i = 0; i < n; i++) {
      const [inRoom, hadItem] = [truth.room[a] === i, truth.item[a] === i];
      clues.push({
        text: `${people[a]} was ${inRoom ? "" : "not "}in the ${rooms[i]}.`,
        holds: (w) => (w.room[a] === i) === inRoom,
        direct: inRoom,
      });
      clues.push({
        text: `${people[a]} ${hadItem ? "had" : "did not have"} the ${items[i]}.`,
        holds: (w) => (w.item[a] === i) === hadItem,
        direct: hadItem,
      });
      // Read `a` as an item here: was it in room i?
      const together = truth.room[truth.item.indexOf(a)] === i;
      clues.push({
        text: `The ${items[a]} was ${together ? "" : "not "}in the ${rooms[i]}.`,
        holds: (w) => (w.room[w.item.indexOf(a)] === i) === together,
        direct: false,
      });
    }
    for (let b = a + 1; b < n; b++) {
      for (let i = 0; i < n; i++) {
        if (truth.room[a] === i || truth.room[b] === i) {
          clues.push({ text: `Either ${people[a]} or ${people[b]} was in the ${rooms[i]}.`, holds: (w) => w.room[a] === i || w.room[b] === i, direct: false });
        }
        if (truth.item[a] === i || truth.item[b] === i) {
          clues.push({ text: `Either ${people[a]} or ${people[b]} had the ${items[i]}.`, holds: (w) => w.item[a] === i || w.item[b] === i, direct: false });
        }
      }
    }
  }
  return clues;
}

export const join = (parts: readonly string[]) =>
  parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;

/**
 * Walks through the clues, most useful first, noting each fact the moment every
 * remaining possibility agrees on it. The steps are deductions, not a template.
 */
function explain(clues: readonly Clue[], people: readonly string[], rooms: readonly string[], items: readonly string[]): string[] {
  let left = allWorlds(people.length);
  const todo = [...clues];
  const known = new Set<string>();
  const steps: string[] = [];
  let used: string[] = [];
  while (todo.length > 0) {
    let best = 0;
    let bestLeft = left;
    todo.forEach((clue, i) => {
      const after = left.filter(clue.holds);
      if (after.length < bestLeft.length) [best, bestLeft] = [i, after];
    });
    used.push(todo.splice(best, 1)[0]!.text.replace(/\.$/, ""));
    left = bestLeft;
    const facts: string[] = [];
    people.forEach((person, p) => {
      const { room, item } = left[0]!;
      if (left.every((w) => w.room[p] === room[p])) facts.push(`${person} was in the ${rooms[room[p]!]}`);
      if (left.every((w) => w.item[p] === item[p])) facts.push(`${person} had the ${items[item[p]!]}`);
    });
    const fresh = facts.filter((fact) => !known.has(fact));
    if (fresh.length === 0) continue;
    fresh.forEach((fact) => known.add(fact));
    const learned = fresh.filter((fact) => !used.includes(fact));
    steps.push(learned.length ? `${used.join(". ")}. So ${join(learned)}.` : `${used.join(". ")}.`);
    used = [];
  }
  return steps;
}

export const peopleFor = (level: number) => (level <= 2 ? 3 : level <= 6 ? 4 : 5);

/** Whether the clues leave exactly one possible arrangement. */
export const settles = (clues: readonly Clue[], n: number) => {
  let count = 0;
  for (const world of allWorlds(n)) if (clues.every((c) => c.holds(world)) && ++count > 1) return false;
  return count === 1;
};

function buildCase(rng: Rng, level: number): LogicCase {
  const n = peopleFor(level);
  const scene = rng.pick(SCENES);
  const people = rng.shuffle(PEOPLE).slice(0, n);
  const rooms = rng.shuffle(scene.rooms).slice(0, n);
  const items = rng.shuffle(scene.items).slice(0, n);
  const truth = rng.pick(allWorlds(n));
  const askItem = rng.int(0, n - 1);
  const culprit = truth.item.indexOf(askItem);

  // Easier levels get one or two plain facts to start from. Never the answer itself.
  const pool = rng.shuffle(trueClues(truth, people, rooms, items));
  const giveaway = `${people[culprit]} had the ${items[askItem]}.`;
  const facts = pool.filter((c) => c.direct && c.text !== giveaway).slice(0, level <= 2 ? 1 : level <= 4 ? 2 : level <= 6 ? 1 : 0);
  const indirect = pool.filter((c) => !c.direct);

  // Add only clues that rule something out, until one arrangement is left.
  const chosen: Clue[] = [];
  let left = allWorlds(n);
  for (const clue of [...facts, ...indirect]) {
    if (left.length === 1) break;
    const after = left.filter(clue.holds);
    if (after.length < left.length) {
      chosen.push(clue);
      left = after;
    }
  }
  return assembleCase({ place: scene.place, people, rooms, items, askItem, truth, clues: rng.shuffle(withoutSpares(chosen, n)) });
}

/** Drops clues that the others already make unnecessary, latest first. */
export function withoutSpares(clues: readonly Clue[], n: number): Clue[] {
  const kept = [...clues];
  for (const clue of clues.toReversed()) {
    if (settles(kept.filter((c) => c !== clue), n)) kept.splice(kept.indexOf(clue), 1);
  }
  return kept;
}

interface CaseParts {
  place: string;
  people: readonly string[];
  rooms: readonly string[];
  items: readonly string[];
  askItem: number;
  truth: World;
  clues: readonly Clue[];
}

export function assembleCase({ place, people, rooms, items, askItem, truth, clues }: CaseParts): LogicCase {
  return {
    intro: `${join(people)} were at ${place}. Each was in a different room, and each had a different item. The rooms were the ${join(rooms)}. The items were the ${join(items)}.`,
    clues: clues.map((c) => c.text),
    question: `Who had the ${items[askItem]}?`,
    options: people,
    answerIndex: truth.item.indexOf(askItem),
    explanation: explain(clues, people, rooms, items),
    solution: people.map((_, p) => ({ room: rooms[truth.room[p]!]!, item: items[truth.item[p]!]! })),
  };
}

/** Why the chosen person is ruled out, pointing at the step that settles it. */
export function explainWrongPick({ options, solution, explanation, question }: LogicCase, chosen: number): string {
  const person = options[chosen]!;
  const { item } = solution[chosen]!;
  const step = explanation.findIndex((line) => line.includes(`${person} had the ${item}`)) + 1;
  const wanted = question.replace(/^Who had |\?$/g, "");
  return `${person} had the ${item}${step ? `, which step ${step} settles` : ""}. Everyone had one item, so ${person} can't have had ${wanted}.`;
}

export const engine: Engine<LogicRound, LogicPuzzle, AnswerMoves> = {
  version: 1,
  deal: (seed, level) => ({ cases: Array.from({ length: CASES }, (_, i) => buildCase(createRng(partSeed(seed, i)), level)) }),
  mix: (round, stored) => ({ cases: [...(stored as LogicCase[]), ...round.cases].slice(0, round.cases.length) }),
  present: ({ cases }) => ({
    cases: cases.map(({ intro, clues, question, options, source }) => ({ intro, clues, question, options, ...(source && { source }) })),
  }),
  maxDurationMs: () => LOGIC_LIMIT_MS,

  grade({ cases }, { answers, ms }) {
    requireLength(answers, cases.length);
    const right = cases.filter((c, i) => answers[i] === c.answerIndex).length;
    const answered = answers.filter((a) => a !== null).length;
    return {
      accuracy: right / cases.length,
      quality: blend(guessAdjusted(right, answered - right, cases.length, cases[0]!.options.length), speedBetween(ms, 100_000, LOGIC_LIMIT_MS), 0.2),
      durationMs: ms,
      minimumMs: answered * 1000,
      review: cases.map((c, i) => {
        const chosen = answers[i]!;
        const wrong = chosen !== null && chosen !== c.answerIndex && chosen in c.options;
        return { chosen, answer: c.answerIndex, explanation: c.explanation, ...(wrong && { note: explainWrongPick(c, chosen) }) };
      }),
    };
  },
};
