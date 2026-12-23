import { expect, it } from "vitest";
import { games } from "@/config/games";
import { filterGames } from "./filter-games";

const all = { text: "", skill: null, demand: null };
const ids = (filter: Partial<Parameters<typeof filterGames>[1]>) => filterGames(games, { ...all, ...filter }).map((g) => g.id);

it("matches words in any order, whatever their case", () => {
  expect(ids({})).toHaveLength(8);
  expect(ids({ text: " MATRIX memory " })).toEqual(["memory-matrix"]);
  expect(ids({ text: "zzz" })).toEqual([]);
});

it("combines filters", () => {
  expect(ids({ skill: "Logic" })).toEqual(["pattern-iq", "sudoku", "logic-detective"]);
  expect(ids({ skill: "Logic", demand: "Demanding" })).toEqual(["logic-detective"]);
});
