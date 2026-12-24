import { expect, type Page, test } from "@playwright/test";
import { existingPlayer, randomIp, signIn } from "../support/players";

test.use({ extraHTTPHeaders: async ({}, provide) => provide({ "x-forwarded-for": randomIp() }) });

/** Everything the browser refused to load or run. */
async function watch(page: Page) {
  const refused: string[] = [];
  await page.exposeFunction("reportRefused", (text: string) => void refused.push(text));
  await page.addInitScript(() =>
    document.addEventListener("securitypolicyviolation", (event) =>
      void (window as unknown as { reportRefused(text: string): void }).reportRefused(`${event.violatedDirective} ${event.blockedURI} on ${location.pathname}`),
    ),
  );
  return refused;
}

test("every page works within its content security policy", async ({ page, request, isMobile }) => {
  test.skip(isMobile, "Policies don't depend on size.");
  test.slow();
  const refused = await watch(page);
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  const visit = async (path: string) => {
    const reply = await page.goto(path);
    const headers = reply!.headers();
    expect(headers["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    // Shows that the page's own scripts ran.
    await expect(page.locator("html"), path).toHaveClass(/dark/);
    await page.waitForLoadState("networkidle");
    return headers["content-security-policy"]!;
  };
  for (const path of ["/", "/offline", "/forgot-password", "/nowhere"]) await visit(path);
  for (const path of ["/sign-in", "/sign-up", "/games", "/leaderboard", "/play/stroop"]) expect(await visit(path)).toContain("'nonce-");

  const { email } = await existingPlayer(request, "Asha");
  await signIn(page, email);
  await expect(page).toHaveURL("/dashboard");
  const policies = new Set<string>();
  for (const path of ["/dashboard", "/analytics", "/profile", "/settings", "/live", "/challenges/daily", "/challenges/weekly", "/play/sudoku"]) {
    const policy = await visit(path);
    expect(policy).not.toMatch(/script-src[^;]*unsafe-inline/);
    policies.add(policy);
  }
  // A new nonce each time, or it would be no secret.
  expect(policies.size).toBe(8);
  await page.goto("/live");
  await page.getByRole("button", { name: "Open the room" }).click();
  await expect(page.getByTestId("room-code")).toBeVisible();
  await page.waitForTimeout(1000);
  expect(refused).toEqual([]);
  expect(problems).toEqual([]);
});

test("a script slipped into a player's page doesn't run", async ({ page, request }) => {
  const { email } = await existingPlayer(request);
  await signIn(page, email);
  await expect(page).toHaveURL("/dashboard");
  await page.goto("/profile");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const ran = await page.evaluate(async () => {
    const image = document.createElement("div");
    image.innerHTML = '<img src="/missing.png" onerror="window.slipped = true">';
    const script = document.createElement("script");
    script.textContent = "window.slipped = true";
    document.body.append(image, script);
    await new Promise((resolve) => setTimeout(resolve, 500));
    return "slipped" in window;
  });
  expect(ran).toBe(false);
});

test("the session cookie is out of reach of page scripts", async ({ page, context, request }) => {
  const { email } = await existingPlayer(request);
  await signIn(page, email);
  await expect(page).toHaveURL("/dashboard");
  const session = (await context.cookies()).filter((cookie) => cookie.name.includes("auth-token"));
  expect(session.length).toBeGreaterThan(0);
  for (const cookie of session) expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  expect(await page.evaluate(() => document.cookie)).not.toContain("auth-token");
});

test("search engines and link previews get what they need, and no private pages", async ({ page, request, baseURL }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /dashboard");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url!));
  expect(listed.length).toBeGreaterThan(10);
  for (const url of listed) {
    expect(url.origin).toBe(new URL(baseURL!).origin);
    expect((await request.get(url.pathname)).status(), url.pathname).toBe(200);
  }
  await page.goto("/");
  const image = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect((await request.get(new URL(image!).pathname)).headers()["content-type"]).toBe("image/png");
});
