export interface PlayProps<Puzzle, Moves> {
  puzzle: Puzzle;
  onFinish(moves: Moves): void;
}
