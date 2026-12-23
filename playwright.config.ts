import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const SUPABASE_PORT = 54399;
const SUPABASE = `http://localhost:${SUPABASE_PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // Only for machines that supply their own Chromium instead of `npx playwright install`.
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined },
  },
  projects: [
    { name: "desktop", testIgnore: "*.serial.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", testIgnore: "*.serial.spec.ts", use: { ...devices["Pixel 7"] } },
    { name: "faults", testMatch: "*.serial.spec.ts", dependencies: ["desktop", "mobile"] },
  ],
  webServer: [
    {
      command: "node tests/support/fake-supabase.mjs",
      url: `${SUPABASE}/test/health`,
      env: { FAKE_SUPABASE_PORT: String(SUPABASE_PORT) },
      reuseExistingServer: false,
    },
    {
      command: `npm run build && npm run start -- -p ${PORT}`,
      url: `http://localhost:${PORT}`,
      timeout: 180_000,
      // A server left over from an old build would make results meaningless.
      reuseExistingServer: false,
      // These win over .env.local, so the tests never touch a real project.
      env: {
        NEXT_PUBLIC_SITE_URL: `http://localhost:${PORT}`,
        NEXT_PUBLIC_SUPABASE_URL: SUPABASE,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
        SUPABASE_SECRET_KEY: "sb_secret_test",
        NEXT_PUBLIC_AUTH_GOOGLE: "true",
        // The same stand-in answers as Gemini.
        GEMINI_API_KEY: "test-key",
        GEMINI_BASE_URL: SUPABASE,
        GEMINI_DAILY_LIMIT: "100000",
      },
    },
  ],
});
