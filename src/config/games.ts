export const gameIds = [
  "memory-matrix",
  "pattern-iq",
  "stroop",
  "mental-maths",
  "sudoku",
  "dual-n-back",
  "logic-detective",
  "reaction-speed",
] as const;
export type GameId = (typeof gameIds)[number];

export const skills = ["Memory", "Logic", "Focus", "Arithmetic", "Speed"] as const;
export type Skill = (typeof skills)[number];

/** How demanding a game feels at its first level. Each game then has eight levels of its own. */
export const demands = ["Light", "Moderate", "Demanding"] as const;
export type Demand = (typeof demands)[number];

export interface GameInfo {
  id: GameId;
  name: string;
  skill: Skill;
  demand: Demand;
  /** A typical round, in words. */
  length: string;
  description: string;
  howTo: readonly string[];
  /** How the levels differ. */
  levels: string;
  /** Games that begin with a timed signal get a short countdown first. */
  countdown: boolean;
}

export const games: readonly GameInfo[] = [
  {
    id: "memory-matrix",
    name: "Memory Matrix",
    skill: "Memory",
    demand: "Light",
    length: "1 minute",
    description: "Tiles light up, then go dark. Rebuild the pattern from memory on a board that grows as you clear it.",
    howTo: [
      "Watch which tiles light up.",
      "When they go dark, press the same tiles in any order.",
      "A round is five boards, each harder than the last. Three mistakes end a board.",
    ],
    levels: "Higher levels light more tiles on a bigger board.",
    countdown: true,
  },
  {
    id: "pattern-iq",
    name: "Pattern IQ",
    skill: "Logic",
    demand: "Moderate",
    length: "2 minutes",
    description: "A sequence of numbers or shapes has one gap. Work out the rule and pick the piece that belongs there.",
    howTo: [
      "Find the rule behind the sequence, then choose what fills the gap.",
      "Eight sequences in two and a half minutes. Skip any you can't see.",
      "Wrong picks cost marks, so skipping beats a blind guess. Every rule is explained at the end.",
    ],
    levels: "Higher levels bring in new kinds of rule.",
    countdown: false,
  },
  {
    id: "stroop",
    name: "Stroop Challenge",
    skill: "Focus",
    demand: "Light",
    length: "1 minute",
    description: "Name the ink colour, not the word it spells.",
    howTo: [
      "A colour word appears, usually printed in a different colour.",
      "Press the colour of the ink and ignore the word. Keys 1 to 4 work too.",
      "Twenty words, each with its own time limit. Quick, correct answers score most.",
    ],
    levels: "Higher levels give you less time for each word, and fewer words that match their ink.",
    countdown: true,
  },
  {
    id: "mental-maths",
    name: "Mental Maths",
    skill: "Arithmetic",
    demand: "Light",
    length: "2 minutes",
    description: "Quick sums that move on to percentages, fractions and missing numbers.",
    howTo: [
      "Type the answer and press Enter. Where there's a question mark, find the missing number.",
      "Twelve questions in two minutes. Leave the box empty and press Enter to skip.",
      "Correct answers matter most, and finishing sooner adds to your score.",
    ],
    levels: "Higher levels move from adding up to percentages, fractions and equations.",
    countdown: true,
  },
  {
    id: "sudoku",
    name: "Sudoku",
    skill: "Logic",
    demand: "Moderate",
    length: "5 to 30 minutes",
    description: "Freshly generated grids, each with exactly one solution, plus notes and hints for when you're stuck.",
    howTo: [
      "Fill the grid so every row, column and 3 by 3 box holds 1 to 9 once each.",
      "Pick a cell, then a number. Turn on notes to pencil in possibilities. Arrow keys and digits work too.",
      "Clashes are marked as you go. A hint fills in one cell, and costs that cell and a little more.",
    ],
    levels: "Higher levels start with fewer numbers, from 46 down to about 25.",
    countdown: false,
  },
  {
    id: "dual-n-back",
    name: "Dual N-Back",
    skill: "Memory",
    demand: "Demanding",
    length: "1 minute",
    description: "Track a position and a spoken letter at the same time, and spot when either one repeats.",
    howTo: [
      "At each step a tile lights up and a letter is spoken.",
      "Press Position if the tile matches the one N steps back. Press Letter if the letter does. Sometimes both do.",
      "Keys A and L work too. Turn your sound on, or choose to show the letters.",
    ],
    levels: "N is 1 on level 1, 2 on levels 2 to 4, 3 on levels 5 to 7, and 4 on level 8.",
    countdown: true,
  },
  {
    id: "logic-detective",
    name: "Logic Detective",
    skill: "Logic",
    demand: "Demanding",
    length: "5 minutes",
    description: "Read the clues, rule people out, and name the only one left.",
    howTo: [
      "Every person was in a different room with a different item. Use the clues to work out who had what.",
      "Four cases in eight minutes. The clues always leave exactly one answer.",
      "Wrong picks cost marks. The full reasoning is shown at the end.",
    ],
    levels: "Higher levels have more people and fewer plain facts.",
    countdown: false,
  },
  {
    id: "reaction-speed",
    name: "Reaction Speed",
    skill: "Speed",
    demand: "Light",
    length: "1 minute",
    description: "Wait for the signal, then press. Jump early and the try is void.",
    howTo: [
      "Wait for a tile to turn solid, then press anywhere on the board or hit Space.",
      "Pressing before the signal voids that try. There are ten tries.",
      "From level 4, some signals are striped decoys. Leave those alone.",
    ],
    levels: "Higher levels vary the wait and the place, and add decoys.",
    countdown: true,
  },
];

export const findGame = (id: string) => games.find((game) => game.id === id);
export const playPath = (id: GameId) => `/play/${id}`;
