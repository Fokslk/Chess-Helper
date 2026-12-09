/** Read-only MAIN-world adapter. Never invokes moves, inputs, network APIs or private services. */
import { getBoard } from './board';
import {
  captureLichessGame,
  isLichessPuzzlePath,
  lichessGameId,
  lichessPlayerGameId,
  lichessRoundFen,
  lichessTvRoundMatches,
} from './lichess-game';
type NativeBoard = HTMLElement & {
  game?: {
    getFEN?: () => unknown;
    getPGN?: () => unknown;
    getHistorySANs?: () => unknown;
    getHistoryFENs?: () => unknown;
  };
};
function publish() {
  const board = getBoard(document) as NativeBoard | null;
  if (!board) return;
  try {
    let game = board.game;
    const errors: string[] = [];
    const read = (key: keyof NonNullable<NativeBoard['game']>) => {
      try {
        return typeof game?.[key] === 'function' ? game[key]!() : undefined;
      } catch (error) {
        errors.push(`${key}: ${String(error)}`);
      }
    };
    let sans = read('getHistorySANs');
    let fens = read('getHistoryFENs');
    let fen = read('getFEN'),
      pgn = read('getPGN');
    let initialFen: unknown, orientation: unknown, variant: unknown;
    if (board.matches('cg-board') && location.hostname === 'lichess.org') {
      const pageGame = readGame();
      const gameId = lichessPlayerGameId(location.pathname) || lichessGameId(location.pathname);
      if (
        pageGame?.kind === 'variant' &&
        (gameId === pageGame.id || lichessTvRoundMatches(board, location.pathname, pageGame.id))
      )
        variant = pageGame.variant;
      if (
        pageGame?.kind === 'round' &&
        board.closest('main.round .round__app') &&
        (gameId === pageGame.id || lichessTvRoundMatches(board, location.pathname, pageGame.id))
      ) {
        initialFen = pageGame.initialFen;
        variant = 'standard';
        fen = lichessRoundFen(board, pageGame);
        if (!fen && pageGame.sans.length) sans = pageGame.sans;
      }
      if (
        pageGame?.kind === 'puzzle' &&
        isLichessPuzzlePath(location.pathname) &&
        board.closest('main.puzzle')
      ) {
        initialFen = pageGame.initialFen;
        variant = 'standard';
      }
      if (
        pageGame?.kind === 'storm' &&
        /^\/storm\/?$/.test(location.pathname) &&
        board.closest('.storm')
      ) {
        fens = pageGame.fens;
        variant = 'standard';
      }
      const api = (
        window as unknown as {
          lichess?: {
            chessground?: () => {
              state?: { orientation?: unknown; dom?: { elements?: { board?: HTMLElement } } };
            };
            analysis?: {
              data?: () => {
                game?: {
                  id?: string;
                  initialFen?: unknown;
                  fen?: unknown;
                  variant?: { key?: unknown };
                  status?: { name?: unknown };
                  winner?: unknown;
                };
              };
            };
          };
        }
      ).lichess;
      const cg = api?.chessground?.();
      if (cg?.state?.dom?.elements?.board === board) {
        orientation = cg.state.orientation;
        const data = api?.analysis?.data?.()?.game;
        initialFen ||= data?.initialFen || (data?.id === 'synthetic' ? data.fen : undefined);
        variant ||= data?.variant?.key;
        if (
          pageGame?.kind === 'replay' &&
          data?.id === pageGame.id &&
          gameId === pageGame.id &&
          data.status?.name === pageGame.status &&
          data.winner === pageGame.winner &&
          (variant === 'standard' || variant === 'fromPosition')
        ) {
          initialFen = pageGame.initialFen;
          pgn = pageGame.pgn;
        }
      }
    }
    if (!game && !initialFen && !orientation && !fens && !variant) return;
    let payload = JSON.stringify({
      url: location.href,
      boardId: board.id,
      fen,
      pgn,
      sans,
      fens,
      initialFen,
      orientation,
      variant,
      error: errors.join('; ') || undefined,
    });
    if (payload.length >= 1500000)
      payload = JSON.stringify({
        url: location.href,
        boardId: board.id,
        fen,
        error: 'History exceeds the adapter size limit; using native FEN.',
      });
    board.dispatchEvent(new CustomEvent('aca-native-position', { bubbles: true, detail: payload }));
  } catch (error) {
    board.dispatchEvent(
      new CustomEvent('aca-native-position', {
        bubbles: true,
        detail: JSON.stringify({ url: location.href, boardId: board.id, error: String(error) }),
      }),
    );
  }
}
document.dispatchEvent(new CustomEvent('aca-native-stop'));
const events = new AbortController();
const readGame = captureLichessGame(document, new URL(location.href), events.signal);
const timer = setInterval(publish, 250);
document.addEventListener(
  'aca-native-stop',
  () => {
    clearInterval(timer);
    events.abort();
  },
  { signal: events.signal },
);
document.addEventListener('aca-native-request', publish, { signal: events.signal });
publish();
