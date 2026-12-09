import { Chess, type Color, type Move, type Square } from 'chess.js';
import { whiteScore } from '../analysis/classification';
import type { Analysis } from '../types';
export interface HumanMove {
  move: string;
  probability: number;
}
export interface TrainingCandidate {
  move: string;
  objectiveCp?: number;
  probability?: number;
  styleScore: number;
  utility: number;
  features: string[];
}
/** Transparent, deterministic training heuristic, never an objective evaluation. */
export function moveFeatures(
  fen: string,
  uci: string,
): { aggression: number; stability: number; features: string[] } {
  const board = new Chess(fen),
    mover = board.turn();
  const pressure = () => {
    const king = board
      .board()
      .flat()
      .find((p) => p?.type === 'k' && p.color !== mover)?.square;
    if (!king) return 0;
    const file = king.charCodeAt(0) - 97,
      rank = Number(king[1]);
    let count = 0;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        if ((!dx && !dy) || file + dx < 0 || file + dx > 7 || rank + dy < 1 || rank + dy > 8)
          continue;
        if (board.isAttacked(`${'abcdefgh'[file + dx]}${rank + dy}` as Square, mover)) count++;
      }
    return count;
  };
  const beforePressure = pressure();
  const m: Move = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const king = board
    .board()
    .flat()
    .find((p) => p?.type === 'k' && p.color !== mover)?.square;
  const features: string[] = [];
  let aggression = 0,
    stability = 0;
  if (m.san.includes('+') || m.san.includes('#')) {
    aggression += 3;
    features.push('check / initiative');
  }
  if (m.captured) {
    aggression += 1.5;
    features.push('capture / tactical contact');
  }
  if (m.flags.includes('k') || m.flags.includes('q')) {
    stability += 3;
    features.push('castling / king safety');
  }
  const file = m.to.charCodeAt(0) - 97,
    rank = Number(m.to[1]);
  if (file >= 2 && file <= 5 && rank >= 3 && rank <= 6 && m.piece !== 'k') {
    aggression += 1;
    stability += 1.5;
    features.push('central piece activity');
  }
  const gainedPressure = pressure() - beforePressure;
  if (gainedPressure > 0) {
    aggression += gainedPressure * 1.5;
    features.push('increased king-ring pressure');
  }
  if (king) {
    const distance = Math.max(
      Math.abs(king.charCodeAt(0) - m.to.charCodeAt(0)),
      Math.abs(Number(king[1]) - rank),
    );
    if (distance <= 2 && m.piece !== 'k') {
      aggression += 2;
      features.push('pressure near opponent king');
    }
  }
  const enemy: Color = mover === 'w' ? 'b' : 'w';
  if (board.isAttacked(m.to as Square, enemy) && !board.isAttacked(m.to as Square, mover)) {
    stability -= 2;
    features.push('exposed piece');
  }
  if (m.piece === 'p' && Math.abs(rank - Number(m.from[1])) === 1) stability += 0.25;
  if (m.piece === 'k' && !m.flags.includes('k') && !m.flags.includes('q')) stability -= 1;
  return { aggression, stability, features };
}
export function trainingCandidates(
  analysis: Analysis,
  human: HumanMove[],
  style: number,
): TrainingCandidate[] {
  const sign = analysis.fen.split(' ')[1] === 'w' ? 1 : -1;
  const top = analysis.variations[0];
  if (!top) return [];
  return analysis.variations
    .filter((v) => v?.moves[0])
    .map((v) => {
      const move = v.moves[0],
        probability = human.find((h) => h.move === move)?.probability || 0;
      const loss = Math.max(0, (whiteScore(top) - whiteScore(v)) * sign);
      const f = moveFeatures(analysis.fen, move);
      const styleScore = (style / 100) * (f.aggression - f.stability);
      // Engine loss dominates. Human likelihood and style only rank plausible study alternatives.
      const utility = -loss / 100 + probability * 0.5 + styleScore * 0.12;
      return { move, objectiveCp: v.cp, probability, styleScore, utility, features: f.features };
    })
    .sort((a, b) => b.utility - a.utility);
}
