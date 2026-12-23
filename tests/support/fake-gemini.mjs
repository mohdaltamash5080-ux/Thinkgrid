/** Stands in for the Gemini Interactions API. `mode` picks how well it behaves. */

const sound = {
  place: "the lighthouse",
  people: ["Mira", "Owen", "Tariq"],
  rooms: ["lamp room", "kitchen", "cellar"],
  items: ["compass", "logbook", "flare"],
  clues: [
    { type: "person_room", person: "Mira", room: "cellar", isTrue: false },
    { type: "item_room", item: "logbook", room: "lamp room", isTrue: true },
    { type: "either_room", person: "Owen", otherPerson: "Tariq", room: "lamp room" },
    { type: "person_item", person: "Owen", item: "logbook", isTrue: false },
    { type: "item_room", item: "compass", room: "kitchen", isTrue: false },
  ],
  askAbout: "compass",
};
// Reads well, but has more than one answer. The solver should throw it out.
const ambiguous = { ...sound, place: "the harbour", clues: sound.clues.slice(0, 2) };

function write(prompt, mode) {
  if (prompt.includes("logic puzzles")) return { cases: prompt.includes("3 people") ? [ambiguous, sound] : [ambiguous] };
  if (prompt.includes("got a puzzle wrong")) {
    const answer = /Correct answer: (.+)/.exec(prompt)[1];
    return { explanation: `That choice looks right at a first glance, because it sits close to the pattern. Follow it to the end and only ${answer} still fits.` };
  }
  const [, id, rounds] = /\((\S+?), \w+\): (\d+) rounds/.exec(prompt);
  const invented = mode === "invented" ? " That is 9731 points better than most players." : "";
  return { summary: `You came back to one game for ${rounds} rounds and kept a steady pace throughout.${invented}`, gameId: id, reason: "It is where your play has been most settled." };
}

/** Returns [status, body]. */
export function answerAsGemini(mode, request, body) {
  if (request.headers["x-goog-api-key"] !== "test-key") return [403, { error: { message: "API key not valid" } }];
  if (body.store !== false || body.response_format?.mime_type !== "application/json" || !body.response_format.schema || !body.model) {
    return [400, { error: { message: "Unexpected request" } }];
  }
  if (mode === "down") return [500, { error: { message: "Internal error" } }];
  const text = mode === "garbage" ? "Here is your answer!" : JSON.stringify(write(body.input, mode));
  return [200, { id: "i1", status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text }] }] }];
}
