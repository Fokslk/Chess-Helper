import { Chess, validateFen, type Square } from 'chess.js';
import {
  PositionTracker,
  positionError,
  replayHistory,
  type NativePosition,
  type PositionCandidate,
} from '../chess/recognition';
import type { PageContext, PositionDiagnostics } from '../types';
import { boardElements } from './board';
import { boardIncompatibility, classifyBoard } from './board-context';
import { isLichessPuzzlePath, stormPositions } from './lichess-game';

export function extractContext(
  doc: Document,
  url: URL,
  board: HTMLElement | null,
  {
    placement,
    pieceFailure,
    lastMoveSquares,
  }: { placement?: string; pieceFailure?: string; lastMoveSquares?: Square[] },
  base: Pick<PageContext, 'platform' | 'orientation'>,
  native?: NativePosition,
  tracker = new PositionTracker(),
): PageContext {
  const nativeMatches = native?.url === url.href && native.board === board;
  const rootFen =
    nativeMatches && typeof native.initialFen === 'string'
      ? native.initialFen
      : board?.getAttribute('data-start-fen');
  const lichessPuzzle =
    base.platform === 'lichess' &&
    isLichessPuzzlePath(url.pathname) &&
    board?.closest('main.puzzle');
  const puzzlePath = lichessPuzzle
    ? [...lichessPuzzle.querySelectorAll('a[href^="/training/"]')]
        .map((link) => link.getAttribute('href') || '')
        .find((path) => /^\/training\/[a-zA-Z0-9]{5}$/.test(path))
    : undefined;
  tracker.reset(board, url.href + (rootFen || '') + (puzzlePath || ''));
  const diagnostics: PositionDiagnostics = {
    boardDetected: boardElements(doc).length > 0,
    boardState: board
      ? placement
        ? 'recognized'
        : 'pieces-unavailable'
      : boardElements(doc).length
        ? 'hidden'
        : 'not-detected',
    boardLayout: board?.matches('.chessboard')
      ? '.chessboard'
      : board?.tagName.toLowerCase() || 'None',
    positionState: 'missing-metadata',
    historyState: 'absent',
    metadataSources: [],
    positionValid: false,
    source: 'None',
    detail: '',
    overlay: 'Waiting for a valid position',
  };
  const metadataErrors: string[] = [];
  const addFen = (value: unknown, source: string) => {
    if (typeof value !== 'string' || !value.trim()) return;
    const fen = value.trim().replace(/\s+/g, ' ');
    const error = positionError(fen);
    if (error) metadataErrors.push(`${source}: ${error}`);
    else candidates.push({ fen, source });
  };
  const scope = board?.closest('main') || doc;
  const visibleResults = [
    ...doc.querySelectorAll(
      '.game__meta .result, .game-over-modal-content .result, [data-game-result], .result-component, .analyse__moves .result, .round__app .result-wrap .result, .analysis-game-title-result, .result-row .game-result, .game-info-tab-game-result, .game-over-modal-shell-content .game-over-modal-title-component',
    ),
  ]
    .filter(
      (e) =>
        !e.closest('.mini-game,.mini-board') &&
        e.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
    )
    .flatMap((e) => {
      const label = (e.getAttribute('data-game-result') || e.textContent || '').trim();
      const score = /^(1-0|0-1|1\/2-1\/2|½-½)$|\((1-0|0-1|1\/2-1\/2|½-½)\)$/.exec(label);
      if (score) return (score[1] || score[2]).replaceAll('½', '1/2');
      if (e.matches('.game-over-modal-title-component')) {
        if (label === 'White Won') return '1-0';
        if (label === 'Black Won') return '0-1';
        if (label === 'Draw') return '1/2-1/2';
      }
      return [];
    });
  const result = visibleResults.length > 0;
  if (nativeMatches && native?.error) diagnostics.nativeError = native.error;
  const candidates: PositionCandidate[] = [];
  let pgn: string | undefined;
  let completed = false;
  let matchingResult = false;
  let replayRoot = rootFen && validateFen(rootFen).ok ? rootFen : undefined;
  const pgns = [
    nativeMatches ? native?.pgn : undefined,
    ...[
      ...doc.querySelectorAll<HTMLTextAreaElement>(
        'textarea.pgn, .pgn textarea, textarea[data-pgn], [data-pgn]',
      ),
    ]
      .filter((e) => !e.closest('.mini-game,.mini-board'))
      .map((e) => e.getAttribute('data-pgn') || e.value || e.textContent || ''),
  ].filter((v): v is string => typeof v === 'string' && !!v && v.length <= 500000);
  if (nativeMatches) addFen(native?.fen, 'Native platform FEN');
  if (
    nativeMatches &&
    base.platform === 'lichess' &&
    /^\/storm\/?$/.test(url.pathname) &&
    board?.closest('.storm') &&
    Array.isArray(native?.fens) &&
    native.fens.length <= 500 &&
    placement
  ) {
    candidates.push(...stormPositions(board, native.fens, placement, lastMoveSquares));
  }
  if (!tracker.anchored && rootFen) addFen(rootFen, 'Native analysis root');
  const exported = [
    board?.getAttribute('data-fen'),
    board?.closest('[data-fen]')?.getAttribute('data-fen'),
    ...[
      ...doc.querySelectorAll<HTMLInputElement>(
        'input[name="fen" i], input[id*="fen" i], input.fen, input[data-fen], input[aria-label*="fen" i], .analyse__underboard input.copyable, textarea.fen',
      ),
    ]
      .filter(
        (e) =>
          !e.closest('.mini-game,.mini-board') &&
          !e.matches('[type="password"],[autocomplete="username"],[name="username" i]') &&
          (e !== doc.activeElement || e.readOnly),
      )
      .map((e) => e.value),
  ];
  for (const fen of exported) addFen(fen, 'Exported FEN');
  const urlFen = url.searchParams.get('fen');
  if (urlFen) {
    if (!tracker.anchored) addFen(urlFen, 'URL FEN');
    if (validateFen(urlFen).ok) replayRoot ||= urlFen;
  }
  if (base.platform === 'lichess' && url.pathname.startsWith('/analysis/')) {
    try {
      const fen = decodeURIComponent(
        url.pathname.replace(/^\/analysis\/(standard\/)?/, ''),
      ).replace(/_/g, ' ');
      if (!tracker.anchored) addFen(fen, 'URL FEN');
      if (validateFen(fen).ok) replayRoot ||= fen;
    } catch {
      /* Malformed URLs cannot supply a position. */
    }
  }
  for (const text of pgns) {
    try {
      const game = new Chess();
      game.loadPgn(text, { strict: true });
      const moves = game.history({ verbose: true });
      // An empty move list or a lone "*" contains no position evidence.
      if (!moves.length && !game.getHeaders().FEN) continue;
      if (positionError(moves[0]?.before || game.fen())) throw new Error('Illegal PGN setup');
      if (moves.length) replayRoot ||= moves[0].before;
      const outcome = game.getHeaders().Result || '';
      const finished =
        moves.length > 0 && (game.isGameOver() || ['1-0', '0-1', '1/2-1/2'].includes(outcome));
      if (!pgn || finished) pgn = game.pgn();
      completed ||= finished;
      matchingResult ||= finished && result && visibleResults.every((score) => score === outcome);
      if (moves.length) diagnostics.historyState = 'replayed';
      const positions: PositionCandidate[] = moves.map((m) => ({
        fen: m.after,
        source: 'PGN history',
        previous: { fen: m.before, san: m.san },
      }));
      positions.unshift({ fen: moves[0]?.before || game.fen(), source: 'PGN history' });
      candidates.push(...positions.reverse());
    } catch {
      diagnostics.historyState = 'invalid';
      diagnostics.detail = 'Page PGN could not be legally replayed.';
    }
  }
  if (
    nativeMatches &&
    Array.isArray(native?.sans) &&
    native.sans.length <= 4000 &&
    native.sans.every((s) => typeof s === 'string')
  ) {
    const roots = Array.isArray(native.fens)
      ? native.fens.filter((f): f is string => typeof f === 'string' && validateFen(f).ok)
      : [];
    const start = rootFen && validateFen(rootFen).ok ? rootFen : roots[0];
    if (start)
      try {
        candidates.push(...replayHistory(native.sans, start).reverse());
        diagnostics.historyState = 'replayed';
      } catch {
        diagnostics.historyState = 'invalid';
        diagnostics.detail = 'Native move history could not be legally replayed.';
      }
  }
  const selectors = [
    '.tview2 move',
    '.move-list .move-text-component',
    '.vertical-move-list .move-text-component',
    'wc-simple-move-list .node',
    '[data-san]',
  ];
  const nodes =
    selectors.map((s) => [...scope.querySelectorAll<HTMLElement>(s)]).find((a) => a.length) || [];
  const selected = nodes.findIndex(
    (n) => n.matches('.active,.selected,.a1t') || !!n.closest('.node.selected,.node-highlight'),
  );
  if (selected >= 0) {
    try {
      const pathOf = (n: HTMLElement) => n.getAttribute('p') || n.getAttribute('data-node-path');
      const currentPath = pathOf(nodes[selected]);
      const line = currentPath
        ? nodes
            .filter((n) => {
              const p = pathOf(n);
              return p && currentPath.startsWith(p);
            })
            .sort((a, b) => pathOf(a)!.length - pathOf(b)!.length)
        : nodes.slice(0, selected + 1);
      // Lichess move paths use two characters per ply. A puzzle must include every move to the selection.
      const completePuzzlePath =
        !lichessPuzzle ||
        (currentPath &&
          currentPath.length === line.length * 2 &&
          line.every((node, index) => pathOf(node)?.length === (index + 1) * 2));
      const fromStart = !!replayRoot && completePuzzlePath;
      if (!fromStart) {
        diagnostics.historyState = 'unanchored';
      } else {
        const sans = line.map((n) =>
          (
            n.getAttribute('data-san') ||
            n.querySelector(':scope > san')?.textContent ||
            n.textContent ||
            ''
          )
            .trim()
            .replace(/^\d+\.(\.\.)?\s*/, '')
            .replace(/[!?]+$/g, '')
            .replace(/[♔♚]/g, 'K')
            .replace(/[♕♛]/g, 'Q')
            .replace(/[♖♜]/g, 'R')
            .replace(/[♗♝]/g, 'B')
            .replace(/[♘♞]/g, 'N'),
        );
        const start = replayRoot!;
        candidates.push({ ...replayHistory(sans, start).at(-1)!, source: 'SAN history' });
        diagnostics.historyState = 'replayed';
      }
    } catch {
      diagnostics.historyState = 'invalid';
      diagnostics.detail = 'Visible moves are partial or invalid; waiting for full history.';
    }
  }
  const variant =
    (nativeMatches ? native.variant : undefined) ||
    board?.closest('[data-variant]')?.getAttribute('data-variant') ||
    board?.closest('main')?.className.match(/\bvariant-([a-zA-Z0-9_-]+)/)?.[1] ||
    url.searchParams.get('variant');
  diagnostics.contextKind = classifyBoard(url, base.platform, {
    relay: !!board?.closest('main.is-relay'),
    terminalResult: result,
    completedPgn: matchingResult,
  });
  const incompatibility = boardIncompatibility(url, base.platform, variant);
  diagnostics.terminalResult = result;
  diagnostics.completedPgn = completed;
  diagnostics.metadataSources = [...new Set(candidates.map((candidate) => candidate.source))];
  const matched = tracker.match(candidates, placement);
  diagnostics.positionValid = !!matched;
  diagnostics.positionState = matched
    ? 'validated'
    : !placement
      ? 'pieces-unavailable'
      : tracker.lastError
        ? 'ambiguous-history'
        : candidates.length
          ? 'placement-mismatch'
          : metadataErrors.length
            ? 'invalid-metadata'
            : 'missing-metadata';
  diagnostics.source = matched?.source || 'None';
  diagnostics.detail = matched
    ? 'chess.js validated the full FEN and it matches the visible pieces.'
    : !board
      ? diagnostics.boardDetected
        ? 'Board elements exist but are hidden or too small; waiting for the visible main board.'
        : 'No supported board element detected on this page.'
      : !placement
        ? pieceFailure || 'Board detected; visible piece placement is unavailable.'
        : tracker.lastError ||
          (candidates.length
            ? 'Complete FEN/history is available but does not match visible pieces. Check board orientation or wait for the position to settle.'
            : metadataErrors[0] ||
              (diagnostics.historyState === 'invalid' || diagnostics.historyState === 'unanchored'
                ? 'Move history is incomplete or has no verified starting position; waiting for a complete FEN or legal move history.'
                : 'Board recognized; waiting for complete FEN or legal move history. Turn, castling and en passant are not inferred from pieces alone.'));
  const allowed = !!matched && !incompatibility;
  const reason = incompatibility ?? (matched ? 'Verified board position.' : diagnostics.detail);
  diagnostics.availability = incompatibility
    ? 'board-unsupported'
    : matched
      ? 'available'
      : 'position-blocked';
  diagnostics.failureStage = incompatibility
    ? 'Board compatibility'
    : !board
      ? 'Board detection'
      : !placement
        ? 'Piece recognition'
        : !allowed
          ? 'Position validation'
          : undefined;
  diagnostics.overlay = allowed
    ? 'Waiting for engine recommendations'
    : 'No analysis output: ' + reason;
  return {
    ...base,
    allowed,
    reason,
    fen: allowed ? matched?.fen : undefined,
    previous: allowed ? matched?.previous : undefined,
    pgn,
    diagnostics,
  };
}
