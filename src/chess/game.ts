import { Chess, validateFen } from 'chess.js';
export interface GameState {
  positions: string[];
  moves: string[];
  pgn: string;
  headers: Record<string, string>;
  completed: boolean;
}
export function importPosition(text: string): GameState {
  const input = text.trim();
  if (!input) throw new Error('Paste a FEN position or a PGN game first.');
  if (input.length > 500000) throw new Error('Import is too large. Limit: 500 KB.');
  if (/^[prnbqkPRNBQK1-8/]+\s+[wb]\s/.test(input)) {
    const valid = validateFen(input);
    if (!valid.ok) throw new Error(valid.error);
    const c = new Chess(input);
    return {
      positions: [c.fen()],
      moves: [],
      pgn: c.pgn(),
      headers: {},
      completed: c.isGameOver(),
    };
  }
  const chess = new Chess();
  try {
    chess.loadPgn(input, { strict: true });
  } catch {
    throw new Error('Invalid PGN. Check the headers and legal move sequence.');
  }
  const history = chess.history({ verbose: true });
  if (!history.length)
    throw new Error('PGN contains no moves. Import a FEN for a single position.');
  return {
    positions: [history[0].before, ...history.map((m) => m.after)],
    moves: history.map((m) => m.san),
    pgn: chess.pgn(),
    headers: chess.getHeaders(),
    completed:
      chess.isGameOver() || ['1-0', '0-1', '1/2-1/2'].includes(chess.getHeaders().Result || ''),
  };
}
export function initialGame(): GameState {
  const c = new Chess();
  return { positions: [c.fen()], moves: [], pgn: '', headers: {}, completed: false };
}
export function legalLine(fen: string, moves: string[]) {
  const board = new Chess(fen);
  const line: { san: string; fen: string; uci: string }[] = [];
  for (const uci of moves.slice(0, 12)) {
    try {
      const m = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      line.push({ san: m.san, fen: m.after, uci });
    } catch {
      break;
    }
  }
  return line;
}
export function sanLine(fen: string, moves: string[]): string[] {
  return legalLine(fen, moves).map(({ san }) => san);
}
