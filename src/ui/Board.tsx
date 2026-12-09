import { Chess, type Square } from 'chess.js';
import { useEffect, useState } from 'react';
import type { Analysis, Settings } from '../types';
import { overlaySvg, whitePercent } from '../rendering/overlay';
import { formatScore } from '../analysis/classification';
const glyph: Record<string, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
export function Board({
  fen,
  side,
  analysis,
  settings,
  onMove,
  locked = false,
}: {
  fen: string;
  side: 'white' | 'black';
  analysis?: Analysis;
  settings: Settings;
  onMove?: (from: string, to: string, promotion: string) => void;
  locked?: boolean;
}) {
  const [selected, setSelected] = useState<string>();
  const [promotion, setPromotion] = useState('q');
  const chess = new Chess(fen);
  useEffect(() => setSelected(undefined), [fen]);
  const moves = selected ? chess.moves({ square: selected as Square, verbose: true }) : [];
  const squares = Array.from({ length: 64 }, (_, i) => {
    const x = side === 'white' ? i % 8 : 7 - (i % 8);
    const y = side === 'white' ? 7 - Math.floor(i / 8) : Math.floor(i / 8);
    return `${'abcdefgh'[x]}${y + 1}` as Square;
  });
  const select = (square: string) => {
    if (locked) return;
    if (selected && moves.some((m) => m.to === square)) {
      onMove?.(selected, square, promotion);
      setSelected(undefined);
    } else setSelected(chess.get(square as Square)?.color === chess.turn() ? square : undefined);
  };
  const white = whitePercent(analysis);
  const bottom = side === 'white' ? white : 100 - white;
  return (
    <div className="board-area">
      {settings.evaluationBar &&
        settings.overlayMode !== 'hidden' &&
        (settings.analysisMode !== 'human' || !!analysis?.variations[0]) && (
          <div
            className={`eval-rail ${side}`}
            aria-label={`White evaluation ${formatScore(analysis?.variations[0])}`}
          >
            <div style={{ height: `${bottom}%` }} />
            <span>
              {formatScore(
                analysis?.variations[0],
                settings.perspective === 'player' && side === 'black' ? -1 : 1,
              )}
            </span>
          </div>
        )}
      <div className="board-column">
        <div
          className="chess-board"
          role="group"
          aria-label={`Interactive chessboard, ${side} orientation`}
        >
          {squares.map((square, i) => {
            const p = chess.get(square);
            const isLegal = moves.some((m) => m.to === square);
            return (
              <button
                key={`${fen}-${square}`}
                className={`square ${(i + Math.floor(i / 8)) % 2 ? 'dark' : 'light'} ${selected === square ? 'selected' : ''}`}
                aria-label={`${square}${p ? ` ${p.color === 'w' ? 'white' : 'black'} ${p.type}` : ''}`}
                onClick={() => select(square)}
                disabled={locked}
              >
                {i % 8 === 0 && <small className="rank">{square[1]}</small>}
                {i > 55 && <small className="file">{square[0]}</small>}
                {p && <span className={`piece ${p.color}`}>{glyph[p.type]}</span>}
                {isLegal && <span className="legal-dot" />}
              </button>
            );
          })}
          <div
            className="board-overlay"
            data-testid="board-overlay"
            dangerouslySetInnerHTML={{
              __html: overlaySvg(
                analysis?.fen === fen ? analysis : undefined,
                settings,
                side,
                'aca-local',
              ),
            }}
          />
        </div>
        <div className="board-caption">
          <span>
            <i className={`turn-dot ${chess.turn()}`} />
            {chess.isCheckmate()
              ? 'Checkmate'
              : chess.isDraw()
                ? 'Drawn position'
                : `${chess.turn() === 'w' ? 'White' : 'Black'} to move${chess.isCheck() ? ' · Check' : ''}`}
          </span>
          <label>
            Promote to{' '}
            <select
              aria-label="Promotion piece"
              value={promotion}
              onChange={(e) => setPromotion(e.target.value)}
            >
              <option value="q">Queen</option>
              <option value="r">Rook</option>
              <option value="b">Bishop</option>
              <option value="n">Knight</option>
            </select>
          </label>
        </div>
      </div>
    </div>
  );
}
