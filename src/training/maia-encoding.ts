/** Maia3 input and policy encoding; see vendor/MAIA.md for upstream attribution. */
import { Chess } from 'chess.js';
import type { HumanMove } from './style';
export function maiaTokens(history: string[]): Float32Array {
  if (!history.length) throw new Error('A validated position is required.');
  const frames = history.slice(-8);
  while (frames.length < 8) frames.unshift(frames[0]);
  const tokens = new Float32Array(64 * 97);
  frames.forEach((fen, frame) => {
    const board = new Chess(fen),
      black = board.turn() === 'b';
    for (const p of board.board().flat()) {
      if (!p) continue;
      const file = p.square.charCodeAt(0) - 97,
        rank = Number(p.square[1]) - 1;
      const square = (black ? 7 - rank : rank) * 8 + file;
      const enemy = black ? p.color === 'w' : p.color === 'b';
      const piece = 'pnbrqk'.indexOf(p.type) + (enemy ? 6 : 0);
      tokens[square * 97 + frame * 12 + piece] = 1;
    }
  });
  return tokens;
}
export function policyIndex(uci: string, black = false): number {
  const file = (i: number) => uci.charCodeAt(i) - 97;
  const rank = (i: number) => (black ? 8 - Number(uci[i]) : Number(uci[i]) - 1);
  if (uci.length === 5) return 4096 + file(0) * 32 + file(2) * 4 + 'qrbn'.indexOf(uci[4]);
  return (rank(1) * 8 + file(0)) * 64 + rank(3) * 8 + file(2);
}
export function legalPolicy(fen: string, logits: Float32Array): HumanMove[] {
  const board = new Chess(fen);
  if (board.isGameOver()) return [];
  const values = board.moves({ verbose: true }).map((m) => {
    const move = m.from + m.to + (m.promotion || '');
    return { move, logit: logits[policyIndex(move, board.turn() === 'b')] };
  });
  if (values.some((v) => !Number.isFinite(v.logit)))
    throw new Error('Neural policy contains invalid logits.');
  const max = Math.max(...values.map((v) => v.logit));
  const probabilities = values.map((v) => ({ move: v.move, probability: Math.exp(v.logit - max) }));
  const sum = probabilities.reduce((n, v) => n + v.probability, 0);
  return probabilities
    .map((v) => ({ ...v, probability: v.probability / sum }))
    .sort((a, b) => b.probability - a.probability);
}
