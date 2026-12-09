import { Chess } from 'chess.js';
import type { Engine } from '../engine/stockfish';
import { engines } from '../engine/catalog';
import { importPosition } from '../chess/game';
import { openingAt } from './openings';
import type { GameRecord } from '../review/record';
import {
  candidate,
  classifyMove,
  evidence,
  expectedWhite,
  methodVersion,
  type Candidate,
  type Report,
} from '../review/method';
import type { Settings } from '../types';

export type ReviewEngine = 'lite';
export const fastDepth = 8;
export const deepDepth = 12;
export const reportKey = (game: GameRecord, id: ReviewEngine, depth: number) =>
  [game.id, game.fingerprint, methodVersion, id, engines[id].version, depth].join('|');
export async function analyzeRecord(
  engine: Engine,
  record: GameRecord,
  settings: Settings,
  depth: number,
  signal: AbortSignal,
  progress: (plies: number) => void,
): Promise<Report> {
  if (![fastDepth, deepDepth].includes(depth) || engine.identity.id !== 'lite')
    throw new Error('Unsupported review search profile.');
  const id = engine.identity.id as ReviewEngine;
  const game = importPosition(record.pgn),
    start = performance.now();
  if (!game.completed || game.moves.length !== record.plies)
    throw new Error('The saved move record is incomplete.');
  const report: Report = {
    key: reportKey(record, id, depth),
    gameId: record.id,
    fingerprint: record.fingerprint,
    method: methodVersion,
    engine: id,
    version: engines[id].version,
    depth,
    opening: record.opening,
    rows: [],
    elapsedMs: 0,
    finishedAt: 0,
  };
  const prefs = { ...settings, threads: 1, hashMb: 16, maximumStrength: true };
  const board = new Chess(game.positions[0]);
  const playedMoves: string[] = [];
  for (const [i, san] of game.moves.entries()) {
    signal.throwIfAborted();
    const fen = board.fen(),
      color = board.turn(),
      number = board.moveNumber(),
      forced = board.moves().length === 1;
    const move = board.move(san),
      uci = move.lan;
    const history = { start: game.positions[0], moves: playedMoves };
    const search = async (d: number) => {
      const root = await engine.analyze(
        fen,
        { ...prefs, depth: d, multiPv: forced ? 1 : 2 },
        undefined,
        undefined,
        history,
      );
      signal.throwIfAborted();
      const best = candidate(fen, root.variations[0]);
      if (best.depth < d || best.uci[0] !== root.bestMove)
        throw new Error('The review engine did not finish the requested candidate search.');
      const second =
        root.variations[1]?.depth === best.depth ? candidate(fen, root.variations[1]) : undefined;
      let actual: Candidate;
      if (best.uci[0] === uci) actual = best;
      else if (second?.uci[0] === uci) actual = second;
      else {
        const one = await engine.analyze(
          fen,
          { ...prefs, depth: d, multiPv: 1 },
          undefined,
          uci,
          history,
        );
        signal.throwIfAborted();
        actual = candidate(fen, one.variations[0]);
        if (actual.uci[0] !== uci || actual.depth < d)
          throw new Error('The played move could not be verified at the requested depth.');
      }
      return { best, second, actual };
    };
    let lines = await search(depth);
    const proof = evidence(fen, lines.best);
    const gap = lines.second
      ? Math.abs(expectedWhite(lines.best) - expectedWhite(lines.second))
      : 0;
    const verify =
      !forced &&
      (proof.sacrifice ||
        ((proof.mate || proof.gain) &&
          (gap >= 0.13 ||
            Math.abs(expectedWhite(lines.best) - expectedWhite(lines.actual)) >= 0.09)));
    if (verify) lines = await search(depth + 2);
    const book = await openingAt(fen),
      nextBook = await openingAt(move.after);
    if (nextBook?.n) report.opening = nextBook.n.join(' · ');
    const classification = classifyMove(
      fen,
      lines.actual,
      lines.best,
      lines.second,
      forced,
      !!book?.m.some(([m]) => m === uci),
      verify,
    );
    report.rows.push({
      ply: i + 1,
      number,
      color,
      san,
      uci,
      best: lines.best,
      actual: lines.actual,
      alternative: lines.second,
      ...classification,
    });
    playedMoves.push(uci);
    progress(i + 1);
  }
  signal.throwIfAborted();
  report.elapsedMs = Math.round(performance.now() - start);
  report.finishedAt = Date.now();
  return report;
}
