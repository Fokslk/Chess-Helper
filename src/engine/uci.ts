import type { Variation } from '../types';
export function parseInfo(line: string, fen: string): Variation | undefined {
  if (
    !line.startsWith('info ') ||
    !line.includes(' pv ') ||
    / (upperbound|lowerbound)( |$)/.test(line)
  )
    return;
  const n = (key: string) => Number(line.match(new RegExp(`(?:^| )${key} (-?\\d+)`))?.[1] ?? 0);
  const score = line.match(/ score (cp|mate) (-?\d+)/);
  if (!score) return;
  const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
  return {
    rank: n('multipv') || 1,
    depth: n('depth'),
    cp: score[1] === 'cp' ? Number(score[2]) * sign : undefined,
    mate: score[1] === 'mate' ? Number(score[2]) * sign : undefined,
    moves:
      line
        .match(/ pv ((?:[a-h][1-8][a-h][1-8][qrbn]?(?: |$))+)/)?.[1]
        .trim()
        .split(/\s+/) || [],
    nodes: n('nodes'),
    nps: n('nps'),
  };
}
