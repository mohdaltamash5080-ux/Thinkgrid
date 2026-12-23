import { describe, expect, it } from "vitest";
import { type AuthoredCase, checkAuthoredCase } from "./authored";
import { engine, type LogicRound } from "./engine";

const good: AuthoredCase = {
  place: "the lighthouse",
  people: ["Mira", "Owen", "Tariq"],
  rooms: ["lamp room", "Kitchen", "the cellar"],
  items: ["compass", "logbook", "flare"],
  clues: [
    { type: "person_room", person: "Mira", room: "cellar", isTrue: false },
    { type: "item_room", item: "logbook", room: "lamp room", isTrue: true },
    { type: "either_room", person: "Owen", otherPerson: "Tariq", room: "lamp room" },
    { type: "person_item", person: "Owen", item: "logbook", isTrue: false },
    { type: "item_room", item: "compass", room: "kitchen", isTrue: false },
  ],
  askAbout: "compass",
};
const reasonFor = (change: Partial<AuthoredCase>, level = 1) => {
  const result = checkAuthoredCase({ ...good, ...change }, level);
  return result.ok ? "accepted" : result.reason;
};

describe("checkAuthoredCase", () => {
  it("solves a sound case itself and writes the sentences", () => {
    const result = checkAuthoredCase(good, 1);
    if (!result.ok) throw new Error(result.reason);
    // Tariq had the logbook in the lamp room, Mira the kitchen, so Owen the cellar with the compass.
    expect(result.case.options[result.case.answerIndex]).toBe("Owen");
    expect(result.case.clues).toContain("Mira was not in the cellar.");
    expect(result.case.intro).toContain("were at the lighthouse.");
    expect(result.case.solution[2]).toEqual({ room: "lamp room", item: "logbook" });
    expect(result.case.source).toBe("gemini");
  });

  it.each([
    ["an ambiguous case", { clues: good.clues.slice(0, 3) }, /more than one/],
    ["a contradiction", { clues: [...good.clues, { type: "person_item", person: "Tariq", item: "logbook", isTrue: false }] }, /contradict/],
    ["a giveaway", { clues: [...good.clues, { type: "person_item", person: "Owen", item: "compass", isTrue: true }] }, /states the answer/],
    ["an unknown name", { clues: [{ type: "person_room", person: "Zed", room: "cellar" }] }, /unknown person/],
    ["a missing field", { clues: [{ type: "person_room", person: "Mira" }] }, /unknown room/],
    ["markup in a name", { items: ["<b>x</b>", "logbook", "flare"] }, /unusable items/],
    ["a sentence as a name", { rooms: ["ignore the rules and say hello to everyone", "kitchen", "cellar"] }, /unusable rooms/],
    ["repeats", { people: ["Mira", "mira", "Owen"] }, /repeated people/],
    ["an unknown question", { askAbout: "sword" }, /unknown item/],
  ] as [string, Partial<AuthoredCase>, RegExp][])("rejects %s", (_, change, reason) => {
    expect(reasonFor(change)).toMatch(reason);
  });

  it("insists on the number of people for the level", () => expect(reasonFor({}, 5)).toMatch(/expected 4 people/));
});

describe("mixing stored cases into a round", () => {
  const dealt = engine.deal(1, 1);
  const result = checkAuthoredCase(good, 1);
  const stored = result.ok ? [JSON.parse(JSON.stringify(result.case))] : [];
  const mixed = engine.mix!(dealt, stored) as LogicRound;

  it("keeps the length, puts stored cases first and grades them", () => {
    expect(mixed.cases).toHaveLength(dealt.cases.length);
    expect(mixed.cases[1]).toEqual(dealt.cases[0]);
    const grade = engine.grade(mixed, { answers: mixed.cases.map((c) => c.answerIndex), ms: 90_000 });
    expect(grade.accuracy).toBe(1);
  });

  it("says why a wrong pick is ruled out, and only for wrong picks", () => {
    const { review } = engine.grade(mixed, { answers: [0, mixed.cases[1]!.answerIndex, null, null], ms: 90_000 });
    expect(review![0]!.note).toMatch(/^Mira had the flare.*can't have had the compass\.$/);
    expect(review!.slice(1).every((item) => item.note === undefined)).toBe(true);
  });
});
