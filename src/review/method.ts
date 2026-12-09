import { Chess } from 'chess.js';
import type { Variation } from '../types';
import { legalLine } from '../chess/game';

export const methodVersion = 'aca-review-1';
export const classes = [
  'Brilliant',
  'Great',
  'Best',
  'Excellent',
  'Good',
  'Book',
  'Inaccuracy',
  'Mistake',
  'Miss',
  'Blunder',
] as const;
export type Classification = (typeof classes)[number];
export type Score = Pick<Variation, 'cp' | 'mate' | 'winner'>;
export interface Candidate extends Score {
  uci: string[];
  san: string[];
  depth: number;
}
export interface ReviewedMove {
  ply: number;
  color: 'w' | 'b';
  number: number;
  san: string;
  uci: string;
  quality: Classification;
  best: Candidate;
  actual: Candidate;
  alternative?: Candidate;
  loss: number;
  cpLoss?: number;
  afterWhite: number;
  reason: string;
}
export interface Report {
  key: string;
  gameId: string;
  fingerprint: string;
  method: string;
  engine: 'lite' | 'full';
  version: string;
  depth: number;
  opening?: string;
  rows: ReviewedMove[];
  elapsedMs: number;
  finishedAt: number;
}
export function expectedWhite(s: Score) {
  if (s.mate !== undefined) {
    if (s.mate === 0 && !s.winner) throw new Error('Mate score is missing its winner.');
    return (s.mate === 0 ? s.winner === 'white' : s.mate > 0) ? 1 : 0;
  }
  if (!Number.isFinite(s.cp)) throw new Error('The review engine returned no exact score.');
  return 1 / (1 + Math.exp(-s.cp! / 260));
}
export function candidate(fen: string, v?: Variation): Candidate {
  if (!v || (!Number.isFinite(v.cp) && v.mate === undefined))
    throw new Error('Missing exact candidate evaluation.');
  const line = legalLine(fen, v.moves.slice(0, 10));
  if (!line.length) throw new Error('The review engine returned no legal continuation.');
  return {
    uci: line.map((m) => m.uci),
    san: line.map((m) => m.san),
    depth: v.depth,
    cp: v.cp,
    mate: v.mate,
    winner: v.winner,
  };
}
const values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
function material(board: Chess, mover: string) {
  return board
    .board()
    .flat()
    .reduce((n, p) => n + (p ? values[p.type] * (p.color === mover ? 1 : -1) : 0), 0);
}
export function evidence(fen: string, best: Candidate) {
  const board = new Chess(fen),
    color = board.turn(),
    start = material(board, color);
  const path = legalLine(fen, best.uci);
  const first = path[0] && board.move(path[0].san);
  const reply = path[1] && board.move(path[1].san);
  const cost = start - material(board, color);
  // Require acceptance of the offered piece on its destination and a verified continuation.
  const sacrifice = !!(
    first &&
    reply &&
    first.piece !== 'p' &&
    reply.to === first.to &&
    reply.captured &&
    values[reply.captured] >= 3 &&
    cost >= 2 &&
    path.length >= 3 &&
    start - material(new Chess(path[2].fen), color) >= 2
  );
  const gain =
    path.length >= 3 &&
    material(new Chess(path[Math.min(5, path.length - 1)].fen), color) - start >= 2;
  const mate =
    best.mate !== undefined &&
    (color === 'w' ? expectedWhite(best) === 1 : expectedWhite(best) === 0);
  return { sacrifice, gain, mate, cost };
}
export function classifyMove(
  fen: string,
  actual: Candidate,
  best: Candidate,
  second: Candidate | undefined,
  forced: boolean,
  book: boolean,
  verified: boolean,
) {
  const white = fen.split(' ')[1] === 'w';
  const value = (s: Score) => (white ? expectedWhite(s) : 1 - expectedWhite(s));
  const loss = Math.max(0, value(best) - value(actual));
  const bestMove = actual.uci[0] === best.uci[0];
  const gap = second ? value(best) - value(second) : 0;
  const proof = evidence(fen, best);
  let quality: Classification, reason: string;
  if (forced) {
    quality = 'Best';
    reason = 'The position had only one legal move.';
  } else if (verified && bestMove && proof.sacrifice && value(best) >= 0.48 && gap >= 0.07) {
    quality = 'Brilliant';
    reason =
      'The best line offers a piece. The verified reply accepts it, and the continuation preserves compensation.';
  } else if (verified && bestMove && gap >= 0.16 && (proof.mate || proof.gain)) {
    quality = 'Great';
    reason =
      'A second search confirmed a critical advantage over the next candidate and a concrete tactical continuation.';
  } else if (
    verified &&
    !bestMove &&
    ((proof.mate && actual.mate === undefined && loss >= 0.1) ||
      (proof.gain && loss >= 0.17 && value(best) >= 0.6))
  ) {
    quality = 'Miss';
    reason = proof.mate
      ? 'The alternative forces mate. The played line gives up that demonstrated win.'
      : 'The alternative wins material in the verified line. The played move loses a substantial part of that advantage.';
  } else if (book && loss <= 0.04) {
    quality = 'Book';
    reason = 'This continuation matches the local opening database at this position.';
  } else if (bestMove) {
    quality = 'Best';
    reason = 'This was the local engine’s first choice.';
  } else if (loss <= 0.025) {
    quality = 'Excellent';
    reason = 'The played move keeps nearly all of the best line’s expected points.';
  } else if (loss <= 0.065) {
    quality = 'Good';
    reason = 'The played line stays close to the best candidate.';
  } else if (loss <= 0.14) {
    quality = 'Inaccuracy';
    reason = 'The alternative preserves a modest advantage in expected points.';
  } else if (loss <= 0.28) {
    quality = 'Mistake';
    reason = 'The played continuation gives up a substantial share of expected points.';
  } else {
    quality = 'Blunder';
    reason = 'The played continuation sharply reduces the mover’s expected points.';
  }
  return {
    quality,
    reason,
    loss,
    afterWhite: expectedWhite(actual),
    cpLoss:
      best.cp !== undefined && actual.cp !== undefined
        ? Math.max(0, (best.cp - actual.cp) * (white ? 1 : -1))
        : undefined,
  };
}
export function playerSummary(rows: ReviewedMove[], color: 'w' | 'b') {
  const moves = rows.filter((row) => row.color === color);
  const cp = moves.flatMap((row) => (row.cpLoss === undefined ? [] : [row.cpLoss]));
  return {
    counts: Object.fromEntries(
      classes.map((c) => [c, moves.filter((row) => row.quality === c).length]),
    ),
    accuracy: moves.length
      ? (100 * moves.reduce((s, r) => s + (1 - r.loss) ** 3, 0)) / moves.length
      : undefined,
    acpl: cp.length ? cp.reduce((a, b) => a + b, 0) / cp.length : undefined,
  };
}
