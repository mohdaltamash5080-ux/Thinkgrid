import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Game engines are pure and deterministic: the server replays them to
    // verify scores, so they may not touch React, the clock or global randomness.
    files: ["src/games/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: ["react", "react-dom", "next/*", "@/components/*"] }],
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: "Use createRng(seed)." },
        { object: "Date", property: "now", message: "Pass time in as an argument." },
      ],
    },
  },
  globalIgnores([".next/**", "next-env.d.ts", "playwright-report/**", "test-results/**"]),
]);
