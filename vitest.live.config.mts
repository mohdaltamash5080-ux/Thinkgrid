import base from "./vitest.config.mts";

/** Talks to the real Gemini, so it only runs when asked: npm run test:gemini */
const live = { ...base, test: { include: ["tests/live/**/*.test.ts"], testTimeout: 90_000 } };

export default live;
