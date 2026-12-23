import { type APIRequestContext, expect, type Page } from "@playwright/test";
import type { GameId } from "../../src/config/games";
import { isMatch, type NBackRound } from "../../src/games/dual-n-back/engine";
import type { LogicRound } from "../../src/games/logic-detective/engine";
import type { MatrixRound } from "../../src/games/memory-matrix/round";
import type { MathsRound } from "../../src/games/mental-maths/engine";
import type { PatternRound } from "../../src/games/pattern-iq/round";
import type { ReactionRound } from "../../src/games/reaction-speed/engine";
import { engines } from "../../src/games/registry";
import type { StroopRound } from "../../src/games/stroop/engine";
import type { SudokuRound } from "../../src/games/sudoku/engine";
import { sql } from "./players";

/** Rebuilds the round the server dealt, answers included, from the seed the browser never sees. */
export async function dealtRound(request: APIRequestContext, userId: string, game: GameId) {
  let row: { seed: number; difficulty: number; content: unknown[] | null } | undefined;
  await expect(async () => {
    [row] = await sql<{ seed: number; difficulty: number; content: unknown[] | null }>(request,
      "select seed, difficulty, content from game_sessions where user_id = $1 and game_id = $2 and status = 'active'", [userId, game]);
    expect(row).toBeDefined();
  }).toPass();
  const round = engines[game].deal(row!.seed, row!.difficulty);
  return row!.content ? engines[game].mix!(round, row!.content) : round;
}

/** Plays each game through its real controls, getting everything right. */
export const perfectPlay: Record<GameId, (page: Page, round: unknown) => Promise<void>> = {
  "memory-matrix": async (page, round) => {
    const { boards } = round as MatrixRound;
    for (const [i, board] of boards.entries()) {
      await expect(page.getByText(`Board ${i + 1} of 5`)).toBeVisible();
      await expect(page.locator('[data-phase="recall"]')).toBeVisible();
      for (const tile of board.targets) await page.locator(`[data-tile="${tile}"]`).click();
    }
  },
  "pattern-iq": async (page, round) => {
    for (const [i, puzzle] of (round as PatternRound).puzzles.entries()) {
      await expect(page.getByText(`Sequence ${i + 1} of 8`)).toBeVisible();
      await page.waitForTimeout(320);
      await page.getByRole("group", { name: "Answers" }).getByRole("button").nth(puzzle.answerIndex).click();
    }
  },
  stroop: async (page, round) => {
    for (const [i, trial] of (round as StroopRound).trials.entries()) {
      await expect(page.getByText(`Word ${i + 1} of 20`)).toBeVisible();
      await page.waitForTimeout(160);
      if (i % 2) await page.keyboard.press(String(trial.ink + 1));
      else await page.getByRole("group", { name: "Ink colour" }).getByRole("button").nth(trial.ink).click();
    }
  },
  "mental-maths": async (page, round) => {
    for (const { prompt, answer } of (round as MathsRound).questions) {
      const box = page.getByLabel(prompt, { exact: true });
      await expect(box).toBeFocused();
      await page.waitForTimeout(320);
      await box.fill(String(answer));
      await box.press("Enter");
    }
  },
  sudoku: async (page, round) => {
    const { givens, solution } = round as SudokuRound;
    for (const [cell, given] of givens.entries()) {
      if (given) continue;
      await page.locator(`[data-cell="${cell}"]`).click();
      await page.keyboard.press(String(solution[cell]));
      // A person takes longer than this, and the server insists on it.
      await page.waitForTimeout(220);
    }
  },
  "dual-n-back": async (page, round) => {
    const { positions, letters, n } = round as NBackRound;
    for (const step of positions.keys()) {
      await expect(page.locator(`[data-step="${step}"]`)).toBeVisible({ timeout: 8000 });
      if (isMatch(positions, n, step)) await page.keyboard.press("a");
      if (isMatch(letters, n, step)) await page.getByRole("button", { name: "Letter" }).click();
    }
  },
  "logic-detective": async (page, round) => {
    for (const [i, c] of (round as LogicRound).cases.entries()) {
      await expect(page.getByText(`Case ${i + 1} of 4`)).toBeVisible();
      await page.waitForTimeout(1050);
      await page.getByRole("button", { name: c.options[c.answerIndex], exact: true }).click();
    }
  },
  "reaction-speed": async (page, round) => {
    for (const [i, trial] of (round as ReactionRound).trials.entries()) {
      await expect(page.getByText(`Try ${i + 1} of 10`)).toBeVisible();
      await expect(page.locator('[data-phase="signal"]')).toBeVisible({ timeout: 8000 });
      if (trial.decoy) continue;
      await page.waitForTimeout(110);
      await page.keyboard.press(" ");
    }
  },
};
