import { Chess } from 'chess.js';
import { positionError } from '../chess/recognition';

export const outcomes = ['1-0', '0-1', '1/2-1/2'] as const;
export type Result = (typeof outcomes)[number];
export type RecordSource = 'chesscom' | 'lichess' | 'practice' | 'import';
export interface GameRecord {
  id: string;
  fingerprint: string;
  source: RecordSource;
  siteId?: string;
  pgn: string;
  white?: string;
  black?: string;
  date?: string;
  opening?: string;
  result: Result;
  plies: number;
  moveCount: number;
  savedAt: number;
}
export function isResult(value: unknown): value is Result {
  return outcomes.some((score) => score === value);
}
export function header(value?: string) {
  const clean = value?.trim().slice(0, 180);
  return clean && !/^[?.\s-]+$/.test(clean) ? clean : undefined;
}
export function siteKey(source: RecordSource, id?: string) {
  if (!id) return;
  const ok =
    source === 'lichess'
      ? /^[a-zA-Z0-9]{8}$/
      : source === 'chesscom'
        ? /^(?:(?:live|daily|master)-\d{1,20}|bot-[a-f0-9-]{36})$/
        : source === 'practice'
          ? /^[a-f0-9-]{36}$/
          : undefined;
  return ok?.test(id) ? source + ':' + id : undefined;
}
export async function recordFromPgn(
  text: string,
  source: RecordSource = 'import',
  siteId?: string,
  expectedPlies?: number,
): Promise<GameRecord> {
  if (typeof text !== 'string' || !text.trim() || text.length > 500000)
    throw new Error('Choose one PGN game under 500 KB.');
  if (siteId && !siteKey(source, siteId)) throw new Error('Invalid source game identifier.');
  const board = new Chess();
  try {
    board.loadPgn(text, { strict: true });
  } catch {
    throw new Error('The move record could not be legally replayed from its starting position.');
  }
  const h = board.getHeaders();
  const moves = board.history({ verbose: true });
  if (
    !moves.length ||
    moves.length > 4000 ||
    (expectedPlies !== undefined && expectedPlies !== moves.length) ||
    (h.PlyCount && (!/^\d+$/.test(h.PlyCount) || Number(h.PlyCount) !== moves.length))
  )
    throw new Error('The complete move history is unavailable.');
  if (
    positionError(moves[0].before) ||
    (h.Variant && !/^(standard|chess|from position|fromposition)$/i.test(h.Variant))
  )
    throw new Error('Game Review requires a legal standard-chess starting position.');
  const tag = /^\s*\[Result\s+"([^"]+)"\s*\]\s*$/gim;
  const tags = [...text.matchAll(tag)];
  const main = text
    .replace(/\{[^}]*\}/gs, ' ')
    .replace(/;[^\r\n]*/g, '')
    .trim();
  const marker = /(?:^|\s)(1-0|0-1|1\/2-1\/2|\*)\s*$/.exec(main)?.[1];
  if (tags.length > 1 || (tags[0] && marker && tags[0][1] !== marker))
    throw new Error('The PGN result and the move record disagree.');
  if (!marker && !board.isCheckmate() && !board.isStalemate() && !board.isInsufficientMaterial())
    throw new Error(
      'The main line has no terminal result marker. Export or import the entire game.',
    );
  const terminal = board.isCheckmate()
    ? board.turn() === 'w'
      ? '0-1'
      : '1-0'
    : board.isStalemate() || board.isInsufficientMaterial()
      ? '1/2-1/2'
      : undefined;
  const declared = marker || tags[0]?.[1];
  if ((declared && !isResult(declared)) || (terminal && declared && terminal !== declared))
    throw new Error(
      'The game is unfinished or its recorded result disagrees with the final position.',
    );
  const result = isResult(declared) ? declared : terminal;
  if (!result)
    throw new Error('A complete game record and final result are needed for Game Review.');
  board.setHeader('Result', result);
  for (const name of ['Site', 'Link']) {
    try {
      const url = new URL(h[name]);
      if (url.hostname === 'lichess.org') {
        const publicPath = url.pathname.replace(
          /^(\/(?:game\/)?[A-Za-z0-9]{8})[A-Za-z0-9]{4}(?=\/|$)/,
          '$1',
        );
        board.setHeader(name, url.origin + publicPath);
      }
    } catch {
      /* Sites can also be a tournament venue in plain text. */
    }
  }
  const sequence = [moves[0].before, ...moves.map((m) => m.lan), result].join('|');
  async function hash(text: string) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('');
  }
  const fingerprint = await hash(sequence);
  const identity =
    siteKey(source, siteId) ||
    'pgn:' +
      (await hash(
        JSON.stringify([
          fingerprint,
          ...['White', 'Black', 'Date', 'UTCDate', 'UTCTime', 'Round', 'Event'].map((k) =>
            header(h[k])?.toLowerCase(),
          ),
        ]),
      ));
  return {
    id: identity,
    fingerprint,
    source,
    siteId,
    pgn: board.pgn({ maxWidth: 0 }),
    white: header(h.White),
    black: header(h.Black),
    date: header(h.UTCDate) || header(h.Date),
    opening: header(h.Opening) || header(h.ECOUrl)?.split('/').pop()?.replace(/-/g, ' '),
    result,
    plies: moves.length,
    moveCount: Math.floor((moves.length + (moves[0].color === 'w' ? 1 : 2)) / 2),
    savedAt: Date.now(),
  };
}
