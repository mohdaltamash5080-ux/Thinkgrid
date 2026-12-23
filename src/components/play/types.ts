export interface PlayProps<Puzzle, Moves> {
  puzzle: Puzzle;
  onFinish(moves: Moves): void;
  /** Live matches only: the answers so far, after each one. */
  onProgress?(moves: Partial<Moves>): void;
}
