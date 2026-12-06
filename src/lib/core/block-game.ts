export const BLOCK_BOARD_SIZE = 8;
export type BlockPiece = { cells: readonly (readonly [number, number])[]; color: number };
export type BlockGame = {
  board: number[];
  tray: (BlockPiece | null)[];
  seed: number;
  score: number;
  lines: number;
  moves: number;
  lastLines: number;
};
const shapes: BlockPiece["cells"][] = [
  [[0, 0]],
  [
    [0, 0],
    [0, 1],
  ],
  [
    [0, 0],
    [1, 0],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
    [0, 3],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
  ],
  [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [2, 1],
  ],
  [
    [0, 1],
    [1, 1],
    [2, 0],
    [2, 1],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
    [1, 1],
  ],
  [
    [0, 0],
    [0, 1],
    [1, 1],
    [1, 2],
  ],
  [
    [0, 1],
    [0, 2],
    [1, 0],
    [1, 1],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
    [1, 0],
    [1, 1],
    [1, 2],
  ],
  [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
    [2, 0],
    [2, 1],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
    [1, 0],
    [1, 1],
    [1, 2],
    [2, 0],
    [2, 1],
    [2, 2],
  ],
];
function deal(seed: number) {
  const tray: BlockPiece[] = [];
  for (let i = 0; i < 3; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    tray.push({ cells: shapes[(seed >>> 8) % shapes.length]!, color: 1 + ((seed >>> 16) % 6) });
  }
  return { tray, seed };
}
export function createBlockGame(seed: number): BlockGame {
  return {
    board: Array<number>(64).fill(0),
    ...deal(seed),
    score: 0,
    lines: 0,
    moves: 0,
    lastLines: 0,
  };
}
export function canPlaceBlock(
  board: readonly number[],
  piece: BlockPiece,
  row: number,
  column: number,
) {
  return (
    Number.isInteger(row) &&
    Number.isInteger(column) &&
    piece.cells.length > 0 &&
    piece.cells.every(
      ([r, c]) =>
        row + r >= 0 &&
        column + c >= 0 &&
        row + r < 8 &&
        column + c < 8 &&
        board[(row + r) * 8 + column + c] === 0,
    )
  );
}
export function hasBlockMove(game: BlockGame) {
  return game.tray.some(
    (piece) =>
      piece &&
      game.board.some((_, position) =>
        canPlaceBlock(game.board, piece, Math.floor(position / 8), position % 8),
      ),
  );
}
/** Place and clear intersecting rows/columns simultaneously; invalid moves change nothing. */
export function placeBlock(game: BlockGame, slot: number, row: number, column: number): BlockGame {
  const piece = game.tray[slot];
  if (!piece || !canPlaceBlock(game.board, piece, row, column)) return game;
  const board = [...game.board];
  for (const [r, c] of piece.cells) board[(row + r) * 8 + column + c] = piece.color;
  const rows = Array.from({ length: 8 }, (_, r) => r).filter((r) =>
    board.slice(r * 8, r * 8 + 8).every(Boolean),
  );
  const columns = Array.from({ length: 8 }, (_, c) => c).filter((c) =>
    Array.from({ length: 8 }, (_, r) => board[r * 8 + c]).every(Boolean),
  );
  const lines = rows.length + columns.length;
  for (let i = 0; i < 64; i++)
    if (rows.includes(Math.floor(i / 8)) || columns.includes(i % 8)) board[i] = 0;
  const tray = game.tray.map((item, i) => (i === slot ? null : item));
  return {
    ...game,
    board,
    ...(tray.every((item) => !item) ? deal(game.seed) : { tray }),
    moves: game.moves + 1,
    lastLines: lines,
    lines: game.lines + lines,
    score: game.score + piece.cells.length + lines * 10 + (lines > 1 ? lines * 5 : 0),
  };
}
export function blockAnswerBonus(game: BlockGame, correct: boolean): BlockGame {
  return correct ? { ...game, score: game.score + 10 } : game;
}
