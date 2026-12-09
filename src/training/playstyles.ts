import { Chess, type Square } from 'chess.js';
import { whiteScore } from '../analysis/classification';
import type { Analysis } from '../types';
import { moveFeatures } from './style';

export const playstyles = [
  ['Balanced', 'Sound moves with active pieces.', 'balance'],
  ['Knight Focus', 'Develop and centralize knights.', 'style'],
  ['Defense', 'Improve king safety and piece protection.', 'shield'],
  ['Attack', 'Build initiative with checks and king pressure.', 'sword'],
  ['Precision', 'Prefer the strongest evaluated move.', 'target'],
] as const;

export function effectivePlaystyle(name: string): string {
  return playstyles.some(([id]) => id === name) ? name : 'Balanced';
}

export function playstylePick(analysis: Analysis | undefined, style: string) {
  const best = analysis?.variations[0];
  if (!analysis || !best) return;
  const turn = analysis.fen.split(' ')[1];
  const sign = turn === 'w' ? 1 : -1;
  const values = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  const lossLimit = style === 'Precision' ? 0 : style === 'Chaos' ? 85 : 45;
  const root = new Chess(analysis.fen);
  const material = (board: Chess, balance: boolean) =>
    board
      .board()
      .flat()
      .reduce(
        (sum, p) => sum + (p ? values[p.type] * (balance && p.color !== turn ? -1 : 1) : 0),
        0,
      );
  const candidates = [];
  for (const row of analysis.variations) {
    if (!row?.moves[0]) continue;
    const loss = Math.max(0, (whiteScore(best) - whiteScore(row)) * sign);
    if (loss > lossLimit || (best.mate !== undefined && row !== best)) continue;
    try {
      const uci = row.moves[0];
      const board = new Chess(analysis.fen);
      const m = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      const { aggression, stability } = moveFeatures(analysis.fen, uci);
      const reply = row.moves[1];
      const land = board.get(m.to as Square);
      const rank = Number(m.to[1]);
      const file = 'abcdefgh'.indexOf(m.to[0]);
      const center = 4 - Math.abs(3.5 - file) - Math.abs(4.5 - rank);
      if (reply)
        board.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
      const investment = material(root, true) - material(board, true);
      const exchange = material(root, false) - material(board, false);
      const king = root.findPiece({ color: turn === 'w' ? 'b' : 'w', type: 'k' })[0];
      const nearKing = king && Math.abs('abcdefgh'.indexOf(king[0]) - file) <= 1;
      const preference: Record<string, number> = {
        Balanced: stability * 2 + aggression,
        'Knight Focus': m.piece === 'n' ? 22 + center * 4 : 0,
        Defense: stability * 7 - aggression,
        Attack: aggression * 7,
        Precision: 0,
      };
      candidates.push({ move: uci, san: m.san, row, loss, score: (preference[style] || 0) - loss });
    } catch {
      // Ignore incomplete or illegal variations.
    }
  }
  return candidates.sort((a, b) => b.score - a.score)[0];
}
