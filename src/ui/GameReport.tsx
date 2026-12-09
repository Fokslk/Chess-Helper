import { useMemo, useState } from 'react';
import { importPosition } from '../chess/game';
import type { GameRecord } from '../review/record';
import { classes, playerSummary, type Report } from '../review/method';
import { engines } from '../engine/catalog';
import type { Settings } from '../types';
import { Board } from './Board';

const icons = ['!!', '!', '★', '◆', '✓', '▤', '?!', '?', '↗', '??'];
export function GameReport({
  record,
  report,
  settings,
}: {
  record: GameRecord;
  report: Report;
  settings: Settings;
}) {
  const game = useMemo(() => importPosition(record.pgn), [record.pgn]);
  const [index, setIndex] = useState(0);
  const rows = report.rows,
    i = Math.min(index, rows.length - 1),
    row = rows[i];
  const select = (j: number) => setIndex(j);
  const white = useMemo(() => playerSummary(rows, 'w'), [rows]),
    black = useMemo(() => playerSummary(rows, 'b'), [rows]);
  const moveLabel = (r: typeof row) => r.number + (r.color === 'w' ? '. ' : '… ') + r.san;
  const boardSettings = { ...settings, evaluationBar: false, arrows: false };
  return (
    <article className="game-report" aria-label="Game review report">
      <h3>
        {record.white || 'White'} <small>vs</small> {record.black || 'Black'}
      </h3>
      <p>
        {report.opening || 'Opening unidentified'} · {record.result} · {record.moveCount} moves (
        {record.plies} plies)
        {record.date ? ' · ' + record.date : ''}
      </p>
      <table aria-label="Move classifications for both players">
        <thead>
          <tr>
            <th>Classification</th>
            <th>White</th>
            <th>Black</th>
          </tr>
        </thead>
        <tbody>
          {classes.map((c, k) => (
            <tr key={c}>
              <th scope="row">
                <span className={'grade ' + c.toLowerCase()}>{icons[k]}</span>
                {c}
              </th>
              <td>{white.counts[c]}</td>
              <td>{black.counts[c]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h4>Move history</h4>
      <div className="review-history" aria-label="Saved move classifications">
        {rows.map((r, j) => (
          <button key={r.ply} aria-pressed={j === i} onClick={() => select(j)} title={r.quality}>
            <span className={'grade ' + r.quality.toLowerCase()}>
              {icons[classes.indexOf(r.quality)]}
            </span>
            {moveLabel(r)} · {r.quality}
          </button>
        ))}
      </div>
      <h4>
        {moveLabel(row)} · {row.quality}
      </h4>
      <div className="review-board">
        <Board
          fen={game.positions[i + 1]}
          side={row.color === 'b' ? 'black' : 'white'}
          settings={boardSettings}
          locked
        />
      </div>
      <small>
        {(engines as Record<string, { name: string } | undefined>)[report.engine]?.name ??
          'Stockfish'}{' '}
        · Depth {report.depth} · {report.method} · {(report.elapsedMs / 1000).toFixed(1)} s
      </small>
    </article>
  );
}
