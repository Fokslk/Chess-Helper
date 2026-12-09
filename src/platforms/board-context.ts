import type { PageContext, PositionDiagnostics } from '../types';
import { isLichessPuzzlePath, lichessGameId, lichessPlayerGameId } from './lichess-game';

type Platform = PageContext['platform'];
type BoardKind = NonNullable<PositionDiagnostics['contextKind']>;

interface BoardSignals {
  relay?: boolean;
  terminalResult: boolean;
  completedPgn: boolean;
}

/** The label describes the page. Only matching result and PGN evidence identify a completed game. */
export function classifyBoard(url: URL, platform: Platform, signals: BoardSignals): BoardKind {
  if (platform === 'unknown') return 'unsupported';
  const route =
    platform === 'chesscom'
      ? url.pathname.replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/)/i, '')
      : url.pathname;

  if (platform === 'lichess' && /^\/(?:tv|broadcast)(?:\/|$)/.test(route)) return 'broadcast';

  if (platform === 'chesscom') {
    if (/^\/puzzles\/learning\/?$/.test(route)) return 'puzzle-training';
    if (/^\/puzzles\/problem\/\d+\/?$/.test(route)) return 'puzzle-review';
    if (/^\/(?:puzzles?|daily|daily-chess-puzzle)(?:\/|$)/.test(route)) return 'puzzle-challenge';
    if (/^\/(?:play\/(?:computer|bots)(?:\/|$)|practice\/custom\/?$)/.test(route))
      return 'practice';
    if (
      /^\/(?:games\/view\/\d+|analysis\/game\/master\/\d+(?:\/(?:analysis|review))?)\/?$/.test(
        route,
      )
    )
      return 'master';
    if (/^\/analysis\/game\/(?:live|daily)\/\d+(?:\/(?:analysis|review))?\/?$/.test(route))
      return signals.terminalResult && signals.completedPgn ? 'completed' : 'game-review';
  } else {
    if (isLichessPuzzlePath(route)) return 'puzzle-challenge';
    if (/^\/study\/[a-zA-Z0-9]{8}(?:\/[a-zA-Z0-9]{8})?\/?$/.test(route))
      return signals.relay ? 'broadcast' : 'study';
    if (/^\/practice(?:\/|$)/.test(route)) return 'practice';
  }

  if (platform === 'chesscom' && /^\/analysis\/game(?:\/|$)/.test(route)) return 'board';
  if (/^\/analysis(?:\/|$)/.test(route)) return 'analysis';

  const game =
    platform === 'chesscom'
      ? /^\/(?:play\/online(?:\/|$)|game\/(?:(?:live|daily)\/)?\d+\/?$)/.test(route)
      : lichessGameId(route) || lichessPlayerGameId(route);
  if (game) return signals.terminalResult && signals.completedPgn ? 'completed' : 'human-game';
  return 'board';
}

export function boardIncompatibility(url: URL, platform: Platform, variant?: string | null) {
  if (platform === 'unknown' || url.protocol !== 'https:')
    return 'Board integration is unavailable on this site.';

  const rules = variant?.toLowerCase();
  const variantPath =
    platform === 'lichess' &&
    /^\/analysis\/(?:chess960|kingofthehill|threecheck|antichess|atomic|horde|racingkings|crazyhouse)(?:\/|$)/i.test(
      url.pathname,
    );
  if (
    variantPath ||
    (platform === 'chesscom' &&
      /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?variants(?:\/|$)/i.test(url.pathname)) ||
    (rules &&
      !['standard', 'chess'].includes(rules) &&
      !(platform === 'lichess' && rules === 'fromposition'))
  )
    return 'This engine analyzes standard chess positions.';
}
