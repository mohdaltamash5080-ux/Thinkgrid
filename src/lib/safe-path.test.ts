import { expect, it } from "vitest";
import { safePath } from "./safe-path";

it.each(["/dashboard", "/dashboard?tab=1#top"])("keeps %s", (path) => expect(safePath(path)).toBe(path));

it.each([
  "https://evil.example",
  "//evil.example",
  "/\\evil.example",
  "/\t/evil.example",
  "javascript:alert(1)",
  "dashboard",
  "",
  null,
  ["/a"],
])("replaces %j", (path) => expect(safePath(path)).toBe("/dashboard"));
