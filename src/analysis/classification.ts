import type { Variation } from '../types';
export function whiteScore(v: Variation): number {
  if (v.mate !== undefined)
    return v.mate === 0
      ? v.winner === 'white'
        ? 100000
        : v.winner === 'black'
          ? -100000
          : 0
      : Math.sign(v.mate) * (100000 - Math.min(9999, Math.abs(v.mate)));
  return v.cp ?? 0;
}
export function formatScore(v?: Variation, sign = 1): string {
  if (!v) return '—';
  if (v.mate === 0 && v.winner)
    return `${v.winner === (sign === 1 ? 'white' : 'black') ? '' : '−'}M0`;
  return v.mate !== undefined
    ? `${v.mate * sign < 0 ? '−' : ''}M${Math.abs(v.mate)}`
    : `${(v.cp ?? 0) * sign > 0 ? '+' : ''}${(((v.cp ?? 0) * sign) / 100).toFixed(2)}`;
}
export function scoreClass(v?: Variation, sign = 1): string {
  const value = v ? whiteScore(v) * sign : 0;
  return `evaluation ${value > 0 ? 'white-favored' : value < 0 ? 'black-favored' : 'equal'}${v?.mate !== undefined ? ' mate-score' : ''}`;
}
export function classify(loss: number, isBest = false): string {
  if (isBest) return 'Best';
  if (loss < 20) return 'Excellent';
  if (loss < 50) return 'Good';
  if (loss < 100) return 'Inaccuracy';
  if (loss < 200) return 'Mistake';
  return 'Blunder';
}
