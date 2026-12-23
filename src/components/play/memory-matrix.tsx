"use client";

import { useEffect, useEffectEvent, useReducer, useRef, useState } from "react";
import { MatrixGrid, placeOf, tileLook } from "@/components/games/matrix-grid";
import { initialState, matrixReducer, MAX_MISTAKES } from "@/games/memory-matrix/engine";
import { type MatrixBoard, type MatrixMoves, type MatrixRound, recallLimitMs } from "@/games/memory-matrix/round";
import { useTimeLimit } from "./hooks";
import { Hud } from "./hud";
import type { PlayProps } from "./types";

type BoardMoves = MatrixMoves["boards"][number];

export default function MemoryMatrixPlay({ puzzle, onFinish, onProgress }: PlayProps<MatrixRound, MatrixMoves>) {
  const [index, setIndex] = useState(0);
  const done = useRef<BoardMoves[]>([]);

  const next = (moves: BoardMoves) => {
    done.current.push(moves);
    if (done.current.length === puzzle.boards.length) onFinish({ boards: done.current });
    else {
      setIndex(done.current.length);
      onProgress?.({ boards: [...done.current] });
    }
  };

  return <Board key={index} board={puzzle.boards[index]!} progress={`Board ${index + 1} of ${puzzle.boards.length}`} onDone={next} />;
}

function Board({ board, progress, onDone }: { board: MatrixBoard; progress: string; onDone(moves: BoardMoves): void }) {
  const [state, dispatch] = useReducer(matrixReducer, board, (b) => matrixReducer(initialState, { type: "load", ...b }));
  const { phase, config, targets, found, missed } = state;
  const limitMs = recallLimitMs(board);
  const presses = useRef<number[]>([]);
  const recallFrom = useRef(0);
  const recallMs = useRef(0);
  const leftMs = useTimeLimit(phase === "recall" ? limitMs : null, () => dispatch({ type: "timeout" }));
  const finish = useEffectEvent(() => onDone({ presses: presses.current, ms: recallMs.current }));

  useEffect(() => {
    if (phase === "showing") {
      const timer = setTimeout(() => dispatch({ type: "hide" }), config.revealMs);
      return () => clearTimeout(timer);
    }
    if (phase === "recall") {
      recallFrom.current = performance.now();
      return;
    }
    recallMs.current = Math.min(limitMs, performance.now() - recallFrom.current);
    // Long enough to see what was missed.
    const timer = setTimeout(finish, phase === "failed" ? 1600 : 700);
    return () => clearTimeout(timer);
  }, [phase, config.revealMs, limitMs]);

  const press = (tile: number) => {
    presses.current.push(tile);
    dispatch({ type: "press", tile });
  };

  const left = targets.length - found.length;
  const status =
    phase === "showing" ? "Memorise the pattern"
    : phase === "cleared" ? "Cleared"
    : phase === "failed" ? "Outlined tiles are the ones you had left"
    : `${left} ${left === 1 ? "tile" : "tiles"} to find, ${MAX_MISTAKES - missed.length} ${MAX_MISTAKES - missed.length === 1 ? "mistake" : "mistakes"} left`;

  return (
    <div className="board mx-auto max-w-[27rem] [--around:13rem]">
      <Hud progress={progress} leftMs={phase === "recall" ? leftMs : limitMs} limitMs={limitMs} />
      <MatrixGrid size={config.size} phase={phase} canPress={phase === "recall"} onPress={press} look={(tile) => tileLook(state, tile)} />
      <p role="status" className="mt-4 text-center font-medium">
        {status}
        {phase === "showing" && <span className="sr-only">. Lit tiles: {targets.map((t) => placeOf(t, config.size)).join("; ")}.</span>}
      </p>
    </div>
  );
}
