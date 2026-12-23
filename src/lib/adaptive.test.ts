import { describe, expect, it } from "vitest";
import { type FormRound, suggestLevel } from "./adaptive";

/** A round that reached a share of its level's best possible score. */
const at = (level: number, share: number, accuracy = share): FormRound => ({ level, score: Math.round(share * (200 + 100 * level)), accuracy });
const pick = (...form: FormRound[]) => {
  const { level, change } = suggestLevel(form);
  return [level, change];
};

describe("suggestLevel", () => {
  it("starts new players on level 1", () => expect(pick()).toEqual([1, "start"]));

  it("moves up after one outstanding round or two good ones", () => {
    expect(pick(at(3, 0.95))).toEqual([4, "up"]);
    expect(pick(at(3, 0.75))).toEqual([3, "stay"]);
    expect(pick(at(3, 0.75), at(3, 0.8))).toEqual([4, "up"]);
  });

  it("moves down only after two poor rounds running", () => {
    expect(pick(at(5, 0.1), at(5, 0.8))).toEqual([5, "stay"]);
    expect(pick(at(5, 0.1), at(5, 0.3))).toEqual([4, "down"]);
  });

  it("judges a level only by rounds since arriving on it", () => {
    // The good round was on level 2, so it says nothing about level 3.
    expect(pick(at(3, 0.8), at(2, 0.9))).toEqual([3, "stay"]);
    expect(pick(at(3, 0.2), at(4, 0.1), at(3, 0.1))).toEqual([3, "stay"]);
  });

  it("stays between the first level and the last", () => {
    expect(pick(at(8, 1), at(8, 1))).toEqual([8, "stay"]);
    expect(pick(at(1, 0), at(1, 0))).toEqual([1, "stay"]);
  });

  it("asks accurate but slow players for speed", () => {
    expect(suggestLevel([at(4, 0.6, 1)]).reason).toMatch(/quicker/);
  });

  it("settles instead of bouncing for a steady player", () => {
    // Scores a little under what moves up, over and over.
    let level = 4;
    const form: FormRound[] = [];
    for (let i = 0; i < 20; i++) {
      form.unshift(at(level, 0.6));
      level = suggestLevel(form).level;
    }
    expect(level).toBe(4);
  });
});
