import { Chess, DEFAULT_POSITION } from 'chess.js';
import { positionError, type NativePosition } from '../chess/recognition';
import { isResult, type Result, type RecordSource } from './record';
import type { Checkpoint } from './library';

export interface WebsiteGame {
  source: 'lichess' | 'chesscom';
  siteId?: string;
  bot?: boolean;
}
export function websiteGame(url: URL): WebsiteGame | undefined {
  if (url.protocol !== 'https:') return;
  if (url.hostname === 'lichess.org') {
    const match =
      /^\/(?:game\/)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(?:white|black))?(?:\/analysis)?\/?$/.exec(
        url.pathname,
      );
    if (match && !['analysis', 'training', 'practice', 'features', 'password'].includes(match[1]))
      return { source: 'lichess', siteId: match[1] };
  } else if (['www.chess.com', 'chess.com'].includes(url.hostname)) {
    const match =
      /(?:^\/(?:analysis\/)?game\/(live|daily)\/|^\/live\/game\/|^\/games\/view\/)(\d+)(?:\/|$)/.exec(
        url.pathname,
      );
    if (match)
      return {
        source: 'chesscom',
        siteId:
          (match[1] || (url.pathname.startsWith('/games/') ? 'master' : 'live')) + '-' + match[2],
      };
    if (/^\/play\/computer(?:\/|$)|^\/practice\/custom\/?$/.test(url.pathname))
      return { source: 'chesscom', bot: true };
  }
}
export function visibleOutcome(doc: Document): Result | undefined {
  const found = new Set<Result>();
  for (const el of doc.querySelectorAll(
    '[data-game-result],.result-component,.result-wrap .result,.game__meta .result,.analyse__moves .result,.analysis-game-title-result,.result-row .game-result,.game-info-tab-game-result,.game-over-modal-title-component,.game-over-modal-content .result',
  )) {
    if (el.closest('.mini-game,.mini-board') || !el.getClientRects().length) continue;
    const label = (el.getAttribute('data-game-result') || el.textContent || '')
      .trim()
      .replace(/½/g, '1/2')
      .replace(/[–—]/g, '-');
    const match = label.match(/(?:^|[\s(])(1-0|0-1|1\/2-1\/2)(?:[\s)]|$)/);
    const result =
      match?.[1] ||
      (/^white (?:wins|won)\b/i.test(label)
        ? '1-0'
        : /^black (?:wins|won)\b/i.test(label)
          ? '0-1'
          : /^draw(?:n)?(?:\s|$)/i.test(label)
            ? '1/2-1/2'
            : '');
    if (isResult(result)) found.add(result);
  }
  return found.size === 1 ? [...found][0] : undefined;
}
export function extendCheckpoint(
  key: string,
  fen: string,
  native: Pick<NativePosition, 'initialFen' | 'sans' | 'fens'> | undefined,
  old?: Checkpoint,
): Checkpoint | undefined {
  if (positionError(fen)) return;
  const startsNormally =
    fen === DEFAULT_POSITION ||
    (Array.isArray(native?.fens) && native.fens[0] === DEFAULT_POSITION);
  const initial =
    native?.initialFen || old?.root || (startsNormally ? DEFAULT_POSITION : undefined);
  if (typeof initial !== 'string' || positionError(initial)) return;
  const root = new Chess(initial).fen();
  if (old && (old.key !== key || old.root !== root)) return;
  const game = new Chess(root);
  try {
    if (Array.isArray(native?.sans) && native.sans.length && native.sans.length <= 4000) {
      for (const san of native.sans) game.move(san, { strict: true });
      if (game.fen() === fen) return { key, root, sans: game.history(), fen, time: Date.now() };
    }
    if (old?.fen === fen) return old;
    const last = new Chess(old?.fen || root);
    if (last.fen() === fen && !old) return { key, root, sans: [], fen, time: Date.now() };
    const moves = last.moves({ verbose: true }).filter((m) => m.after === fen);
    if (moves.length === 1)
      return { key, root, sans: [...(old?.sans || []), moves[0].san], fen, time: Date.now() };
  } catch {
    /* A partial line stays partial. */
  }
}
export function selectedFinalHistory(doc: Document, entry: Checkpoint) {
  const disabled = doc.querySelector(
    'button[title*="Next Move" i]:disabled,button[aria-label*="Next Move" i]:disabled,.round__app bo3 button[data-ply="-"]:nth-of-type(3),button[data-cy="move-list-next"]:disabled',
  );
  if (!disabled) return false;
  for (const selector of [
    '.round__app app > z7yx',
    'wc-simple-move-list .node',
    '.vertical-move-list .move-text-component',
  ]) {
    const nodes = [...doc.querySelectorAll(selector)].filter(
      (el) => !el.closest('.variation,.mini-game') && el.textContent?.trim() !== '…',
    );
    if (
      nodes.length !== entry.sans.length ||
      !nodes.at(-1)?.closest('.a1t,.selected,.node-highlight,.active')
    )
      continue;
    if (
      nodes.every(
        (el, i) =>
          (
            el.getAttribute('data-san') ||
            el.querySelector('san')?.textContent ||
            el.textContent ||
            ''
          )
            .trim()
            .replace(/[!?]+$/, '') === entry.sans[i],
      )
    )
      return true;
  }
  return false;
}
export function completedCheckpoint(
  entry: Checkpoint,
  fen: string,
  result: Result,
  finalSelection = false,
) {
  if (entry.fen !== fen || !entry.sans.length) return;
  const replay = new Chess(entry.root);
  for (const san of entry.sans) replay.move(san, { strict: true });
  if (replay.fen() !== fen) return;
  if (
    !finalSelection &&
    !replay.isCheckmate() &&
    !replay.isStalemate() &&
    !replay.isInsufficientMaterial()
  )
    return;
  replay.setHeader('Result', result);
  return replay.pgn();
}
export interface ArchiveHint {
  username?: string;
  month?: string;
}
export function archiveHint(doc: Document, pgn?: string): ArchiveHint {
  const time = doc.querySelector(
    'main time[datetime],.game-info-tab time[datetime],meta[property="article:published_time"]',
  );
  const date = time?.getAttribute('datetime') || time?.getAttribute('content') || '';
  const user = doc.querySelector(
    'a.user-username-link[href*="/member/"],.player-component a[href*="/member/"],.game-info-tab a[href*="/member/"]',
  );
  const tagUser = /^\[(?:White|Black)\s+"([a-z0-9_-]{2,50})"\]/im.exec(pgn || '')?.[1];
  const tagDate = /^\[(?:UTCDate|Date)\s+"(\d{4})\.(\d{2})\./m.exec(pgn || '');
  return {
    username:
      tagUser || user?.getAttribute('href')?.match(/\/member\/([a-z0-9_-]+)(?:[/?#]|$)/i)?.[1],
    month: tagDate ? tagDate[1] + '-' + tagDate[2] : date.match(/^(\d{4}-\d{2})/)?.[1],
  };
}
async function readLimited(response: Response, limit: number) {
  if (!response.ok)
    throw new Error(
      response.status === 429
        ? 'The public archive is rate limited. Try again later.'
        : 'The public archive did not return this game.',
    );
  const reader = response.body?.getReader();
  if (!reader) throw new Error('The public archive returned no game record.');
  const decoder = new TextDecoder();
  let size = 0,
    text = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error('This public archive is too large. Import its game PGN instead.');
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}
export async function publicRecord(
  game: WebsiteGame,
  hint: ArchiveHint,
  signal: AbortSignal,
  request: typeof fetch = fetch,
) {
  const options: RequestInit = {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal,
  };
  if (game.source === 'lichess' && /^[a-zA-Z0-9]{8}$/.test(game.siteId || '')) {
    const pgn = await readLimited(
      await request(
        'https://lichess.org/game/export/' + game.siteId + '?clocks=false&evals=false&opening=true',
        { ...options, headers: { Accept: 'application/x-chess-pgn' } },
      ),
      500000,
    );
    const link = /^\[Site\s+"([^"]+)"\]/im.exec(pgn)?.[1];
    if (!link || websiteGame(new URL(link))?.siteId !== game.siteId)
      throw new Error('The public export belongs to a different game.');
    return pgn;
  }
  if (
    game.source === 'chesscom' &&
    /^(live|daily)-\d+$/.test(game.siteId || '') &&
    /^[a-z0-9_-]{2,50}$/i.test(hint.username || '') &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(hint.month || '')
  ) {
    const url =
      'https://api.chess.com/pub/player/' +
      hint.username!.toLowerCase() +
      '/games/' +
      hint.month!.replace('-', '/');
    const json = JSON.parse(await readLimited(await request(url, options), 8000000));
    const match =
      Array.isArray(json.games) &&
      json.games.find((item: { url?: string; pgn?: string }) => {
        try {
          return (
            typeof item.pgn === 'string' && websiteGame(new URL(item.url!))?.siteId === game.siteId
          );
        } catch {
          return false;
        }
      });
    if (match) return match.pgn as string;
  }
  throw new Error(
    'A complete public game record is unavailable. Import a completed PGN or PGN file.',
  );
}
export type IncomingGame = {
  pgn: string;
  source: RecordSource;
  siteId?: string;
  expectedPlies?: number;
  result?: Result;
};
