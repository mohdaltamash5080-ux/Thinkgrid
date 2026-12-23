import { expect, it } from "vitest";
import { profileSchema } from "./profile-forms";

const base = { displayName: "Asha", username: "asha_1", avatarKey: "tile-3", isPublic: true };
const ok = (change: object) => profileSchema.safeParse({ ...base, ...change }).success;

it("accepts ordinary profiles, in any script", () => {
  expect(ok({})).toBe(true);
  expect(ok({ displayName: "आशा" })).toBe(true);
});

it("cleans hidden characters out of names", () => {
  expect(profileSchema.parse({ ...base, displayName: " A\u200b\n sha\u202e " }).displayName).toBe("A sha");
  expect(ok({ displayName: "\u200b\u202e" })).toBe(false);
});

it.each(["ab", "a".repeat(21), "with space", "<b>", "admin", "Think_Grid", "MODERATOR1"])("refuses the username %s", (username) => {
  expect(ok({ username })).toBe(false);
});

it("refuses avatars that do not exist", () => expect(ok({ avatarKey: "../x" })).toBe(false));
