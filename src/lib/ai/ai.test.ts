import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import type { PerformanceRow } from "@/lib/performance";
import { factsAsText, gatherFacts, writeSummary } from "@/lib/summary";
import { problemWith } from "./checks";
import { callGemini, replyText } from "./protocol";
import { logicCasesRequest, summaryRequest } from "./tasks";

describe("replyText", () => {
  it("reads the last model output and skips everything else", () => {
    const step = (type: string, text: string) => ({ type, content: [{ type: "text", text }] });
    expect(replyText({ steps: [step("thought", "hmm"), step("model_output", "{}")] })).toBe("{}");
    for (const odd of [null, {}, { steps: [] }, { steps: [null, { type: "model_output" }] }]) expect(replyText(odd)).toBeNull();
  });
});

describe("callGemini", () => {
  let server: Server;
  let reply: { status: number; body: unknown; delay?: number };
  let seen: { url?: string; key?: string | string[]; body: Record<string, unknown> };
  const ask = (timeoutMs = 1000) =>
    callGemini(
      { apiKey: "secret-key", model: "m", baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}` },
      { prompt: "p", jsonSchema: { type: "object" }, accept: z.object({ a: z.number() }), timeoutMs },
    );
  const output = (text: string) => ({ steps: [{ type: "model_output", content: [{ type: "text", text }] }] });

  beforeAll(async () => {
    server = createServer(async (request, response) => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk as Buffer);
      seen = { url: request.url, key: request.headers["x-goog-api-key"], body: JSON.parse(Buffer.concat(chunks).toString()) };
      setTimeout(() => response.writeHead(reply.status).end(JSON.stringify(reply.body)), reply.delay ?? 0);
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  });
  afterAll(() => server.close());

  it("sends the documented request, keeps the key out of the address and turns storage off", async () => {
    reply = { status: 200, body: output('{"a":1}') };
    expect(await ask()).toEqual({ a: 1 });
    expect(seen.url).toBe("/v1beta/interactions");
    expect(seen.key).toBe("secret-key");
    expect(seen.body).toEqual({
      model: "m", input: "p", store: false,
      response_format: { type: "text", mime_type: "application/json", schema: { type: "object" } },
    });
  });

  it.each([
    [{ status: 429, body: { error: { message: "quota for secret-key" } } }, /answered 429: quota for \[key\]/],
    [{ status: 500, body: "oops" }, /answered 500$/],
    [{ status: 200, body: {} }, /no text/],
    [{ status: 200, body: output("Sure! Here you go") }, /isn't JSON/],
    [{ status: 200, body: output('{"a":"one"}') }, /wrong shape at a/],
  ])("explains a bad reply without leaking the key", async (bad, reason) => {
    reply = bad;
    await expect(ask()).rejects.toThrow(reason);
  });

  it("gives up on a slow reply", async () => {
    reply = { status: 200, body: output('{"a":1}'), delay: 400 };
    await expect(ask(100)).rejects.toThrow();
  });
});

describe("problemWith", () => {
  const facts = "12 rounds, best score 1,240, accuracy 84%";
  it("passes text that sticks to the facts", () => {
    expect(problemWith("You finished 12 rounds and reached 1240, with 84% right.", facts, 200)).toBeNull();
  });
  it.each([
    ["You improved by 15% over this stretch of play.", /figure that isn't/],
    ["Your IQ is clearly going up, keep playing.", /health or intelligence/],
    ["This may delay dementia, so do keep going.", /health or intelligence/],
    ["Read more at https://example.com about this.", /link/],
    ["<b>Well done</b>, that was a good stretch.", /markup/],
    ["Good.", /short/],
    ["word ".repeat(60), /long/],
  ])("stops %j", (text, reason) => expect(problemWith(text, facts, 200)).toMatch(reason));
});

describe("requests", () => {
  it("ask for the right number of people, and only offer real games", () => {
    expect(logicCasesRequest(1, 4).prompt).toContain("3 people");
    expect(logicCasesRequest(8, 4).prompt).toContain("5 people");
    expect(summaryRequest("", ["stroop"]).accept.safeParse({ summary: "", gameId: "chess", reason: "" }).success).toBe(false);
  });
});

describe("summaries", () => {
  const periods = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"];
  const row = (start: string, game: PerformanceRow["game"], rounds: number, accuracy: number, best = 300): PerformanceRow => ({
    start, game, rounds, best, accuracySum: accuracy * rounds, durationMs: 1, reactionMs: null,
  });
  const rows = [
    row("2026-12-01", "stroop", 3, 0.6), row("2026-12-04", "stroop", 3, 0.8, 450),
    row("2026-12-02", "sudoku", 4, 0.9), row("2026-12-03", "sudoku", 4, 0.7),
    row("2026-12-03", "pattern-iq", 1, 1), row("2020-01-01", "stroop", 99, 0),
  ];
  const facts = gatherFacts(rows, { stroop: [{ level: 3, score: 480, accuracy: 1 }] }, periods);

  it("reports trends only with enough rounds on both sides", () => {
    expect(facts.map((f) => [f.game.id, f.rounds, f.trend === null ? null : Number(f.trend.toFixed(2))])).toEqual([
      ["pattern-iq", 1, null], ["stroop", 6, 0.2], ["sudoku", 8, -0.2],
    ]);
  });

  it("says what rose, what slipped, and suggests the game that is ready to move up", () => {
    const text = writeSummary(facts, {}, "Last 30 days")!;
    expect(text.summary).toContain("15 rounds across 3 games");
    expect(text.summary).toContain("Stroop Challenge rose by 20 points");
    expect(text.summary).toContain("In Sudoku it slipped by 20 points");
    expect(text.recommendation).toMatchObject({ gameId: "stroop", level: 4 });
  });

  it("passes its own check, and has nothing to say about nothing", () => {
    const text = writeSummary(facts, {}, "Last 30 days")!;
    expect(problemWith(text.summary, `${factsAsText(facts, "Last 30 days")} ${text.summary}`, 900)).toBeNull();
    expect(writeSummary([], {}, "Last 30 days")).toBeNull();
  });
});
