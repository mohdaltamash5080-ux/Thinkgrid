import { expect, test } from "@playwright/test";
import { existingPlayer, randomIp, signIn } from "../support/players";

test.use({ extraHTTPHeaders: async ({}, provide) => provide({ "x-forwarded-for": randomIp() }) });

test("everything a browser needs to offer an install is there", async ({ page, request }) => {
  await page.goto("/");
  const manifest = await (await request.get((await page.locator('link[rel="manifest"]').getAttribute("href"))!)).json();
  expect(manifest).toMatchObject({ name: "ThinkGrid", display: "standalone", start_url: "/games" });
  for (const icon of [...manifest.icons, { src: await page.locator('link[rel="apple-touch-icon"]').getAttribute("href") }]) {
    const reply = await request.get(icon.src);
    expect(reply.headers()["content-type"]).toBe("image/png");
    if (icon.sizes) {
      const png = await reply.body();
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
    }
  }
  expect((await request.get("/sw.js")).headers()["cache-control"]).toContain("no-cache");
  await expect(page.getByRole("region", { name: "Get the app" })).toBeVisible();
});

test("an install offer from the browser turns into a button", async ({ page }) => {
  await page.goto("/");
  const app = page.getByRole("region", { name: "Get the app" });
  await expect(app.getByRole("listitem").first()).toBeVisible();
  await page.evaluate(() => {
    const offer = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: async () => void (document.title = "asked"),
      userChoice: Promise.resolve({ outcome: "accepted" }),
    });
    window.dispatchEvent(offer);
  });
  await app.getByRole("button", { name: "Install ThinkGrid" }).click();
  await expect(page).toHaveTitle("asked");
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(app.getByText("ThinkGrid is installed.")).toBeVisible();
});

test("all eight games open without a connection, and no account page is ever kept", async ({ page, context, request }) => {
  test.slow();
  const player = await existingPlayer(request, "Secret Name");
  await signIn(page, player.email);
  await expect(page).toHaveURL("/dashboard");
  await page.goto("/settings");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => window.dispatchEvent(new Event("appinstalled"))));
  await page.getByRole("button", { name: "Save games for offline" }).click();
  await expect(page.getByText("Saved. You can play these")).toBeVisible({ timeout: 20_000 });
  const kept = await page.evaluate(async () => {
    const cache = await caches.open("offline-kit-v1");
    const requests = await cache.keys();
    const text = await Promise.all(requests.map(async (r) => (await cache.match(r))!.text()));
    return { paths: requests.map((r) => new URL(r.url).pathname), leaks: text.some((t) => t.includes("Secret Name")) };
  });
  expect(kept.paths.filter((path) => !path.startsWith("/_next/static/"))).toEqual(["/offline"]);
  expect(kept.leaks).toBe(false);

  await context.setOffline(true);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  for (const name of ["Memory Matrix", "Pattern IQ", "Stroop Challenge", "Mental Maths", "Sudoku", "Dual N-Back", "Logic Detective", "Reaction Speed"]) {
    await page.getByRole("button", { name: `Play ${name}` }).click();
    await page.getByRole("button", { name: "Start level 1" }).click();
    await expect(page.locator("[data-playing]").getByText(/1 of|cells left/).first()).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "Quit without scoring" }).click();
    await page.getByRole("button", { name: "All games" }).click();
  }
  await context.setOffline(false);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Hello, Secret Name" })).toBeVisible();
});

test("on a phone, tabs reach every section, and a round has the screen to itself", async ({ page, request, isMobile }) => {
  test.skip(!isMobile);
  test.slow();
  const player = await existingPlayer(request, "Asha");
  await page.setViewportSize({ width: 360, height: 640 });
  await signIn(page, player.email);
  const tabs = page.getByRole("navigation", { name: "Tabs" });
  for (const [tab, heading] of [["Games", "Games"], ["Live", "Live matches"], ["Ranking", "Leaderboard"], ["Profile", "Asha"], ["Home", "Hello, Asha"]]) {
    await tabs.getByRole("link", { name: tab }).click();
    await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    await expect(tabs.getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }

  const lastControl = { "memory-matrix": '[data-tile="8"]', stroop: "text=yellow", sudoku: "text=Hint", "dual-n-back": "text=Position", "reaction-speed": "[data-phase]" };
  for (const [game, control] of Object.entries(lastControl)) {
    await page.goto(`/play/${game}`);
    const start = page.getByRole("button", { name: "Start level 1" });
    await expect(start).toBeInViewport({ ratio: 1 });
    await start.click();
    await expect(tabs).toBeHidden();
    await expect(page.locator("[data-playing]").locator(control).last()).toBeInViewport({ ratio: 1, timeout: 10_000 });
    await page.getByRole("button", { name: "Quit without scoring" }).click();
    await expect(tabs).toBeVisible();
  }
});
