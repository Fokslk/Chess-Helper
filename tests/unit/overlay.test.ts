import { describe, expect, it } from 'vitest';
import { defaults } from '../../src/settings/storage';
import type { Analysis } from '../../src/types';
import { overlaySvg } from '../../src/rendering/overlay';

const moves = ['e2e4', 'd2d4', 'g1f3', 'c2c4', 'e2e3', 'b1c3'];

function analysis(lines: number): Analysis {
  return {
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    variations: moves.slice(0, lines).map((move, index) => ({
      rank: index + 1,
      depth: 20,
      cp: 30 - index * 5,
      moves: [move],
      nodes: 1000,
      nps: 1000,
    })),
  };
}

describe('board overlay', () => {
  it('draws one engine arrow per configured line', () => {
    for (const lines of [1, 2, 3, 4, 5, 6]) {
      const markup = overlaySvg(
        analysis(lines),
        { ...defaults, multiPv: lines, labels: false, openings: false, threats: false },
        'white',
        'test',
      );
      expect(markup.match(/data-arrow="engine"/g)).toHaveLength(lines);
    }
  });

  it('does not draw more arrows than the configured count', () => {
    const markup = overlaySvg(
      analysis(6),
      { ...defaults, multiPv: 3, labels: false, openings: false, threats: false },
      'white',
      'test',
    );
    expect(markup.match(/data-arrow="engine"/g)).toHaveLength(3);
  });
});
