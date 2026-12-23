import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { dailyPuzzle } from "../../src/games/pattern-iq/engine";

const board = (page: Page) => page.getByRole("region", { name: "Memory Matrix" });
const phase = (page: Page, name: string) => expect(board(page).locator(`[data-phase="${name}"]`)).toBeVisible();

/** Reads the lit tiles during the reveal, as a player would, then waits for them to go dark. */
async function watchPattern(page: Page) {
  await phase(page, "showing");
  const lit = await board(page)
    .locator('[data-look="signal"]')
    .evaluateAll((tiles) => tiles.map((t) => Number((t as HTMLElement).dataset.tile)));
  await phase(page, "recall");
  return lit;
}

const pressTile = (page: Page, tile: number) => board(page).locator(`[data-tile="${tile}"]`).click();

let problems: string[];

test.beforeEach(async ({ page }) => {
  problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  await page.goto("/");
});

test.afterEach(() => expect(problems).toEqual([]));

test("Memory Matrix: clear a level, move up, then fail and restart", async ({ page }) => {
  await board(page).getByRole("button", { name: "Start level 1" }).click();
  for (const tile of await watchPattern(page)) await pressTile(page, tile);
  await expect(board(page).getByText("Level 1 cleared")).toBeVisible();
  await expect(board(page).getByText("Score 30")).toBeVisible();

  await board(page).getByRole("button", { name: "Start level 2" }).click();
  const lit = await watchPattern(page);
  expect(lit).toHaveLength(4);
  const wrong = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((t) => !lit.includes(t)).slice(0, 3);
  for (const tile of wrong) await pressTile(page, tile);
  await expect(board(page).getByText("Round over on level 2")).toBeVisible();

  await board(page).getByRole("button", { name: "Try again" }).click();
  expect(await watchPattern(page)).toHaveLength(3);
});

test("Memory Matrix can be played with the keyboard alone", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "no hardware keyboard");
  await board(page).getByRole("button", { name: "Start level 1" }).focus();
  await page.keyboard.press("Enter");
  const lit = await watchPattern(page);
  await expect(board(page).locator('[data-tile="0"]')).toBeFocused();
  let at = 0;
  for (const tile of lit) {
    for (; Math.floor(at / 3) < Math.floor(tile / 3); at += 3) await page.keyboard.press("ArrowDown");
    for (; at % 3 < tile % 3; at++) await page.keyboard.press("ArrowRight");
    for (; at % 3 > tile % 3; at--) await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
  }
  await expect(board(page).getByText("Level 1 cleared")).toBeVisible();
});

test("daily puzzle accepts the right answer and explains the rule", async ({ page }) => {
  const root = page.getByTestId("daily-puzzle");
  const puzzle = dailyPuzzle((await root.getAttribute("data-day"))!);
  await root.getByRole("group").getByRole("button").nth(puzzle.answerIndex).click();
  await expect(root.getByText("Correct", { exact: true })).toBeVisible();
  await expect(root.getByRole("status")).toContainText(puzzle.explanation);
});

test("daily puzzle marks a wrong pick and takes only one answer", async ({ page }) => {
  const root = page.getByTestId("daily-puzzle");
  const puzzle = dailyPuzzle((await root.getAttribute("data-day"))!);
  const options = root.getByRole("group").getByRole("button");
  await options.nth((puzzle.answerIndex + 1) % 4).click();
  await expect(root.getByText("Not this one")).toBeVisible();
  await options.nth(puzzle.answerIndex).click({ force: true });
  await expect(root.getByText("Not this one")).toBeVisible();
});

test("theme choice survives a reload", async ({ page }) => {
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("button", { name: "Switch between light and dark" }).click();
  await expect(page.locator("html")).toHaveClass(/light/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/light/);
});

test("mobile menu opens, closes with Escape and leads to a section", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile");
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("navigation", { name: "Mobile" })).toBeHidden();
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "Games" }).click();
  await expect(page.getByRole("heading", { name: "Eight games, five skills" })).toBeInViewport();
});

for (const theme of ["dark", "light"] as const) {
  test(`${theme} theme has no detectable accessibility problems`, async ({ page }) => {
    if (theme === "light") await page.getByRole("button", { name: "Switch between light and dark" }).click();
    await page.getByTestId("daily-puzzle").waitFor();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
  });
}

test("nothing overflows sideways, down to 320px", async ({ page }) => {
  for (const width of [320, 375, 768, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("unknown addresses get a 404 page", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("link", { name: "Go to the home page" })).toBeVisible();
  problems = problems.filter((p) => !p.includes("404"));
});
