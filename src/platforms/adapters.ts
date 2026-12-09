import type { Square } from 'chess.js';
import type { PageContext } from '../types';
import { extractContext } from './position-context';
import { PositionTracker, type NativePosition } from '../chess/recognition';
import { getBoard, boardOrientation } from './board';
export { getBoard } from './board';
export function platform(url: URL): PageContext['platform'] {
  return url.hostname === 'lichess.org'
    ? 'lichess'
    : ['www.chess.com', 'chess.com'].includes(url.hostname)
      ? 'chesscom'
      : 'unknown';
}
export function orientation(doc: Document): 'white' | 'black' {
  return boardOrientation(getBoard(doc)).side;
}
export function readContext(
  doc: Document,
  url: URL,
  native?: NativePosition,
  tracker?: PositionTracker,
): PageContext {
  const board = getBoard(doc),
    facing = boardOrientation(board, native);
  let context = extractContext(
    doc,
    url,
    board,
    boardPlacement(doc, facing.side, board),
    { platform: platform(url), orientation: facing.side },
    native,
    tracker,
  );
  if (
    board &&
    facing.source.startsWith('Default') &&
    context.diagnostics?.positionState === 'placement-mismatch'
  ) {
    const opposite = facing.side === 'white' ? 'black' : 'white';
    const aligned = extractContext(
      doc,
      url,
      board,
      boardPlacement(doc, opposite, board),
      { platform: platform(url), orientation: opposite },
      native,
      tracker,
    );
    if (aligned.diagnostics?.positionValid) {
      context = aligned;
      facing.source = 'Visible piece alignment with validated FEN';
    }
  }
  if (context.diagnostics) context.diagnostics.orientationSource = facing.source;
  return context;
}
function boardPlacement(
  doc: Document,
  side: 'white' | 'black',
  board = getBoard(doc),
): { placement?: string; pieceFailure?: string; lastMoveSquares?: Square[] } {
  if (!board) return {};
  const grid = Array.from({ length: 8 }, () => Array<string>(8).fill(''));
  const rect = board.getBoundingClientRect();
  const size = rect.width / 8;
  if (!size || Math.abs(rect.width - rect.height) > rect.width * 0.08)
    return { pieceFailure: 'The board is not square at its current size.' };
  const names: Record<string, string> = {
    pawn: 'p',
    knight: 'n',
    bishop: 'b',
    rook: 'r',
    queen: 'q',
    king: 'k',
  };
  let count = 0;
  for (const piece of board.querySelectorAll<HTMLElement>('piece, .piece')) {
    if (piece.classList.contains('ghost')) continue;
    let x: number, y: number, code: string;
    const square = piece.className.match(/square-([1-8])([1-8])/);
    const token = piece.className.match(/(?:^|\s)([wb])([prnbqk])(?:\s|$)/);
    if (square && token) {
      x = Number(square[1]) - 1;
      y = 8 - Number(square[2]);
      code = token[1] === 'w' ? token[2].toUpperCase() : token[2];
    } else {
      if (piece.classList.contains('dragging') || piece.classList.contains('anim'))
        return { pieceFailure: 'Waiting for the board move or drag to settle.' };
      const name = Object.keys(names).find((n) => piece.classList.contains(n));
      if (!name || (!piece.classList.contains('white') && !piece.classList.contains('black')))
        return { pieceFailure: 'A rendered piece has an unrecognized color, type or square.' };
      code = piece.classList.contains('white') ? names[name].toUpperCase() : names[name];
      const transform = doc.defaultView?.getComputedStyle(piece).transform;
      let rawX: number, rawY: number;
      if (board.matches('cg-board') && transform && transform !== 'none') {
        // Chessground anchors use untranslated CSS pixels, independent of sprite
        // overhang (3D sets) and a scaled ancestor's screen-space rectangle.
        const matrix = new DOMMatrixReadOnly(transform);
        rawX = matrix.m41 / (board.clientWidth / 8);
        rawY = matrix.m42 / (board.clientHeight / 8);
      } else {
        const p = piece.getBoundingClientRect();
        rawX = (p.left - rect.left) / size;
        rawY = (p.top - rect.top) / size;
      }
      if (
        !Number.isFinite(rawX) ||
        !Number.isFinite(rawY) ||
        Math.abs(rawX - Math.round(rawX)) > 0.12 ||
        Math.abs(rawY - Math.round(rawY)) > 0.12
      )
        return { pieceFailure: 'A rendered piece is not aligned with a board square.' };
      x = Math.round(rawX);
      y = Math.round(rawY);
      if (side === 'black') {
        x = 7 - x;
        y = 7 - y;
      }
    }
    if (x < 0 || x > 7 || y < 0 || y > 7 || grid[y][x])
      return { pieceFailure: 'Two pieces share a square or a piece is outside the board.' };
    grid[y][x] = code;
    count++;
  }
  if (!count) return { pieceFailure: 'The board has no rendered pieces yet.' };
  const placement = grid
    .map((row) => {
      let s = '',
        empty = 0;
      for (const c of row) {
        if (!c) empty++;
        else {
          if (empty) s += empty;
          empty = 0;
          s += c;
        }
      }
      if (empty) s += empty;
      return s;
    })
    .join('/');
  const lastMoveSquares: Square[] = [];
  if (board.matches('cg-board') && board.closest('.storm')) {
    for (const square of board.querySelectorAll('square.last-move')) {
      const transform = doc.defaultView?.getComputedStyle(square).transform;
      if (!transform || transform === 'none') continue;
      const matrix = new DOMMatrixReadOnly(transform);
      const x = Math.round((matrix.m41 * 8) / board.clientWidth);
      const y = Math.round((matrix.m42 * 8) / board.clientHeight);
      if (x < 0 || y < 0 || x > 7 || y > 7) continue;
      lastMoveSquares.push(
        ('abcdefgh'[side === 'white' ? x : 7 - x] +
          '87654321'[side === 'white' ? y : 7 - y]) as Square,
      );
    }
  }
  return { placement, lastMoveSquares };
}
