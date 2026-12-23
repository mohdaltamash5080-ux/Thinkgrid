import { type Engine, partSeed, requireLength } from "../core/engine";
import { generatePattern, initialState, levelConfig, matrixReducer, type MatrixState } from "./engine";

const BOARDS = 5;

export interface MatrixBoard {
  level: number;
  targets: readonly number[];
}
export interface MatrixRound {
  boards: readonly MatrixBoard[];
}
export interface MatrixMoves {
  /** For each board, the tiles pressed in order and the time spent recalling. */
  boards: readonly { presses: readonly number[]; ms: number }[];
}

export const recallLimitMs = (board: MatrixBoard) => 6000 + board.targets.length * 1500;

function replay(board: MatrixBoard, presses: readonly number[]): MatrixState {
  const shown = matrixReducer(initialState, { type: "load", ...board });
  const ready = matrixReducer(shown, { type: "hide" });
  return presses.reduce((state, tile) => matrixReducer(state, { type: "press", tile }), ready);
}

const dealBoards = (seed: number, level: number): MatrixBoard[] =>
  Array.from({ length: BOARDS }, (_, i) => ({
    level: level + i,
    targets: generatePattern(partSeed(seed, i), levelConfig(level + i)),
  }));

export const engine: Engine<MatrixRound, MatrixRound, MatrixMoves> = {
  version: 1,
  deal: (seed, level) => ({ boards: dealBoards(seed, level) }),
  // The player has to be shown the pattern, so there is nothing to hold back.
  present: (round) => round,
  maxDurationMs: (level) =>
    dealBoards(0, level).reduce((ms, b) => ms + levelConfig(b.level).revealMs + recallLimitMs(b) + 2000, 0),

  grade(round, moves) {
    requireLength(moves.boards, round.boards.length);
    let right = 0;
    let pressed = 0;
    let marks = 0;
    let recallMs = 0;
    let revealMs = 0;
    round.boards.forEach((board, i) => {
      const { presses, ms } = moves.boards[i]!;
      const { phase, found, missed } = replay(board, presses);
      right += found.length;
      pressed += found.length + missed.length;
      // A cleared board loses a fifth per mistake. An unfinished one earns up to half.
      marks += phase === "cleared" ? 1 - missed.length * 0.2 : (found.length / board.targets.length) * 0.5;
      recallMs += Math.min(ms, recallLimitMs(board));
      revealMs += levelConfig(board.level).revealMs;
    });
    return {
      accuracy: pressed ? right / pressed : 0,
      quality: marks / round.boards.length,
      durationMs: revealMs + recallMs,
      minimumMs: revealMs + pressed * 60,
    };
  },
};
