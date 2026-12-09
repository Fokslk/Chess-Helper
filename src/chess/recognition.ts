import { Chess, validateFen, type Square } from 'chess.js';
export interface PositionCandidate {
  fen: string;
  source: string;
  previous?: { fen: string; san: string };
}
export interface NativePosition {
  url: string;
  boardId: string;
  fen?: string;
  pgn?: string;
  sans?: unknown;
  fens?: unknown;
  error?: string;
  /** Local DOM identity is attached by the isolated reader, never serialized. */
  board?: HTMLElement;
  orientation?: 'white' | 'black';
  initialFen?: string;
  variant?: string;
}

/** Check the game state that FEN syntax alone cannot establish. */
export function positionError(fen: string): string | undefined {
  const result = validateFen(fen);
  if (!result.ok) return result.error;
  const game = new Chess(fen);
  const turn = game.turn();
  const inactive = turn === 'w' ? 'b' : 'w';
  const [king] = game.findPiece({ type: 'k', color: inactive });
  if (game.isAttacked(king, turn)) return 'The side that just moved is still in check.';
  const [, , castling, ep] = fen.split(/\s+/);
  for (const [color, rank, kingSide, queenSide] of [
    ['w', '1', 'K', 'Q'],
    ['b', '8', 'k', 'q'],
  ] as const) {
    for (const [right, file] of [
      [kingSide, 'h'],
      [queenSide, 'a'],
    ] as const) {
      if (!castling.includes(right)) continue;
      const king = game.get(`e${rank}`);
      const rook = game.get(`${file}${rank}`);
      if (king?.type !== 'k' || king.color !== color || rook?.type !== 'r' || rook.color !== color)
        return 'A castling right has no corresponding king and rook on their original squares.';
    }
  }
  if (ep !== '-') {
    const file = ep[0];
    const pawn = game.get(`${file}${turn === 'w' ? '5' : '4'}` as Square);
    if (
      pawn?.type !== 'p' ||
      pawn.color !== inactive ||
      game.get(ep as Square) ||
      game.get(`${file}${turn === 'w' ? '7' : '2'}` as Square)
    )
      return 'The en passant target has no matching double pawn advance.';
  }
}

export function replayHistory(sans: string[], startFen = new Chess().fen()): PositionCandidate[] {
  const error = positionError(startFen);
  if (error) throw new Error(error);
  const c = new Chess(startFen);
  const result: PositionCandidate[] = [{ fen: c.fen(), source: 'Move history' }];
  for (const san of sans) {
    const before = c.fen();
    const m = c.move(san);
    result.push({ fen: c.fen(), source: 'Move history', previous: { fen: before, san: m.san } });
  }
  return result;
}
/** Fallback only advances a previously verified full position; it never invents missing metadata. */
export function recognizeTransition(fen: string, placement: string): PositionCandidate | undefined {
  if (!validateFen(fen).ok) return;
  if (fen.split(' ')[0] === placement) return { fen, source: 'Verified position cache' };
  const c = new Chess(fen);
  const candidates = new Map<string, PositionCandidate>();
  for (const move of c.moves({ verbose: true })) {
    if (move.after.split(' ')[0] === placement)
      candidates.set(move.after, {
        fen: move.after,
        source: 'Legal board transition',
        previous: { fen, san: move.san },
      });
  }
  return candidates.size === 1 ? [...candidates.values()][0] : undefined;
}
export class PositionTracker {
  private board?: HTMLElement;
  private known?: string;
  private contextKey = '';
  lastError?: string;
  get anchored() {
    return !!this.known;
  }
  reset(board: HTMLElement | null, contextKey = '') {
    if (board !== this.board || contextKey !== this.contextKey) {
      this.board = board || undefined;
      this.contextKey = contextKey;
      this.known = undefined;
    }
  }
  match(candidates: PositionCandidate[], placement?: string): PositionCandidate | undefined {
    this.lastError = undefined;
    if (!placement) return;
    const matching = candidates.filter(
      (c) => c.fen.split(' ')[0] === placement && validateFen(c.fen).ok,
    );
    // An explicit current position outranks historical positions with the same placement.
    // Preserve all six supplied fields, including an explicit en passant target.
    const sources = ['Native platform FEN', 'Exported FEN', 'SAN history', 'URL FEN'];
    const source = sources.find((name) => matching.some((candidate) => candidate.source === name));
    const selected = source
      ? matching.filter((candidate) => candidate.source === source)
      : matching;
    const unique = new Map(selected.map((c) => [c.fen, c]));
    if (unique.size === 1) {
      const value = [...unique.values()][0];
      this.known = value.fen;
      return value;
    }
    if (unique.size > 1) {
      this.known = undefined;
      this.lastError = source
        ? 'Current position sources disagree on the full FEN for these pieces.'
        : 'Visible pieces match multiple historical FENs. Current turn, castling rights and counters need explicit current-position evidence.';
      return;
    }
    if (this.known) {
      const next = recognizeTransition(this.known, placement);
      if (next) {
        this.known = next.fen;
        return next;
      }
    }
  }
}
