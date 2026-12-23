import { expect, it } from "vitest";
import { isCode, readCode } from "./live";

it("finds the code in whatever was typed or pasted", () => {
  for (const text of ["K7M4QX", " k7m4qx ", "k7m-4qx", "https://thinkgrid.example/live/K7M4QX", "https://thinkgrid.example/live/k7m4qx/"]) {
    expect(readCode(text)).toBe("K7M4QX");
  }
  expect(isCode("K7M4QX")).toBe(true);
  for (const bad of ["K7M4Q", "K7M4Q0", "K7M4QI", "k7m4qx", ""]) expect(isCode(bad)).toBe(false);
});
