import { Chess, DEFAULT_POSITION, validateFen, type Square } from 'chess.js';
import { positionError, type PositionCandidate } from '../chess/recognition';

export function lichessGameId(pathname: string): string | undefined {
  return /^\/(?:game\/)?([a-zA-Z0-9]{8})(?:\/(?:white|black))?(?:\/analysis)?\/?$/.exec(
    pathname,
  )?.[1];
}

export function lichessPlayerGameId(pathname: string): string | undefined {
  return /^\/(?:game\/)?([a-zA-Z0-9]{8})[a-zA-Z0-9]{4}(?:\/(?:white|black))?(?:\/analysis)?\/?$/.exec(
    pathname,
  )?.[1];
}

export function isLichessPuzzlePath(pathname: string) {
  return /^\/(?:training(?:\/|$)|(?:streak|storm)\/?$)/.test(pathname);
}

export function lichessTvRoundMatches(board: HTMLElement, pathname: string, id: string) {
  if (!/^\/tv(?:\/|$)/.test(pathname)) return false;
  const round = board.closest('main.tv-single');
  return !!round?.querySelector(
    `a[href^="/game/${id}/white/analysis#"], a[href^="/game/${id}/black/analysis#"]`,
  );
}

interface CompletedReplay {
  kind: 'replay';
  id: string;
  status: string;
  winner?: 'white' | 'black';
  initialFen: string;
  pgn: string;
}

interface LiveRound {
  kind: 'round';
  id: string;
  initialFen: string;
  firstPly: number;
  sans: string[];
  positions: string[];
}

interface PuzzleRoot {
  kind: 'puzzle';
  initialFen: string;
}

interface StormPositions {
  kind: 'storm';
  fens: string[];
}

interface GamePageData {
  game?: {
    id?: string;
    status?: { name?: string };
    variant?: { key?: string };
    winner?: 'white' | 'black';
    fen?: string;
    turns?: number;
    pgn?: string;
  };
  treeParts?: { ply: number; fen?: string; san?: string }[];
  steps?: { ply: number; fen?: string; san?: string }[];
  tv?: { channel?: string };
  puzzle?: { id?: string; initialPly?: number };
}

function parseReplay(data: GamePageData | undefined, id: string): CompletedReplay | undefined {
  const game = data?.game;
  const status = game?.status?.name;
  const nodes = data?.treeParts;
  if (
    game?.id !== id ||
    !['standard', 'fromPosition'].includes(game.variant?.key || '') ||
    !status ||
    !['mate', 'resign', 'stalemate', 'timeout', 'draw', 'outoftime'].includes(status) ||
    (game.winner !== undefined && game.winner !== 'white' && game.winner !== 'black') ||
    !Array.isArray(nodes) ||
    nodes.length < 2 ||
    nodes.length > 4001
  )
    return;
  const first = nodes[0];
  if (
    !first?.fen ||
    !validateFen(first.fen).ok ||
    !Number.isInteger(first.ply) ||
    game.turns !== first.ply + nodes.length - 1
  )
    return;
  const chess = new Chess(first.fen);
  for (const [index, node] of nodes.slice(1).entries()) {
    if (
      typeof node?.san !== 'string' ||
      typeof node.fen !== 'string' ||
      !validateFen(node.fen).ok ||
      node.ply !== first.ply + index + 1 ||
      chess.move(node.san, { strict: true }).after !== new Chess(node.fen).fen()
    )
      return;
  }
  if (!game.fen || !validateFen(game.fen).ok || chess.fen() !== new Chess(game.fen).fen()) return;
  chess.setHeader(
    'Result',
    game.winner === 'white' ? '1-0' : game.winner === 'black' ? '0-1' : '1/2-1/2',
  );
  return {
    kind: 'replay',
    id,
    status,
    winner: game.winner,
    initialFen: first.fen,
    pgn: chess.pgn(),
  };
}

function parseRound(data: GamePageData | undefined, id: string): LiveRound | undefined {
  const game = data?.game;
  const steps = data?.steps;
  if (
    game?.id !== id ||
    !['standard', 'fromPosition'].includes(game.variant?.key || '') ||
    !Array.isArray(steps) ||
    steps.length > 4001
  )
    return;
  const first = steps[0];
  if (
    !first ||
    !Number.isSafeInteger(first.ply) ||
    first.ply < 0 ||
    typeof first.fen !== 'string' ||
    positionError(first.fen)
  )
    return;
  const chess = new Chess(first.fen);
  const positions = [first.fen];
  const sans: string[] = [];
  for (let i = 1; i < steps.length; i++) {
    const step = steps[i];
    if (
      step?.ply !== first.ply + i ||
      typeof step.san !== 'string' ||
      typeof step.fen !== 'string' ||
      !validateFen(step.fen).ok
    )
      break;
    try {
      const move = chess.move(step.san, { strict: true });
      if (move.after !== new Chess(step.fen).fen()) break;
      positions.push(step.fen);
      sans.push(move.san);
    } catch {
      break;
    }
  }
  return { kind: 'round', id, initialFen: first.fen, firstPly: first.ply, positions, sans };
}

function parsePuzzle(data: GamePageData | undefined): PuzzleRoot | undefined {
  const { game, puzzle } = data || {};
  if (
    !game?.id ||
    !/^[a-zA-Z0-9]{8}$/.test(game.id) ||
    !puzzle?.id ||
    !/^[a-zA-Z0-9]{5}$/.test(puzzle.id) ||
    typeof puzzle.initialPly !== 'number' ||
    !Number.isInteger(puzzle.initialPly) ||
    typeof game.pgn !== 'string' ||
    !game.pgn ||
    game.pgn.length > 40000 ||
    (game.variant?.key && game.variant.key !== 'standard')
  )
    return;
  const moves = game.pgn.trim().split(/\s+/);
  if (moves.length < 1 || moves.length > 4000 || moves.length !== puzzle.initialPly + 1) return;
  const chess = new Chess();
  for (const san of moves) chess.move(san, { strict: true });
  return { kind: 'puzzle', initialFen: DEFAULT_POSITION };
}

function parseStorm(puzzles: unknown): StormPositions | undefined {
  if (!Array.isArray(puzzles) || !puzzles.length || puzzles.length > 500) return;
  const fens = puzzles
    .map((puzzle) =>
      typeof puzzle?.fen === 'string' ? puzzle.fen.trim().replace(/\s+/g, ' ') : '',
    )
    .filter((fen) => fen.length < 160 && validateFen(fen).ok);
  if (fens.length) return { kind: 'storm', fens };
}

const stormCache = new WeakMap<HTMLElement, { key: string; positions: PositionCandidate[] }>();

export function stormPositions(
  board: HTMLElement,
  fens: unknown[],
  placement: string,
  squares: Square[] = [],
): PositionCandidate[] {
  const inputs = fens.filter((fen): fen is string => typeof fen === 'string' && fen.length < 160);
  const key = inputs.join('\n') + '|' + placement + '|' + squares.join(',');
  const cached = stormCache.get(board);
  if (cached?.key === key) return cached.positions;
  const positions: PositionCandidate[] = [];
  for (const fen of inputs) {
    if (fen.split(' ')[0] === placement && !positionError(fen)) {
      positions.push({ fen, source: 'Puzzle preset FEN' });
      continue;
    }
    if (squares.length !== 2 || !validateFen(fen).ok) continue;
    const puzzle = new Chess(fen);
    // Storm shows the opponent’s first move before analysis can see the preset.
    for (const from of squares) {
      if (puzzle.get(from)?.color !== puzzle.turn()) continue;
      for (const move of puzzle.moves({ square: from, verbose: true })) {
        if (
          squares.includes(move.to) &&
          move.after.split(' ')[0] === placement &&
          !positionError(fen)
        )
          positions.push({
            fen: move.after,
            source: 'Puzzle preset move',
            previous: { fen, san: move.san },
          });
      }
    }
  }
  stormCache.set(board, { key, positions });
  return positions;
}

const roundPositions = new WeakMap<
  HTMLElement,
  { initialFen: string; line: string; fen?: string }
>();

/** Reconstruct the selected round position from the verified starting FEN and ordered SAN. */
export function lichessRoundFen(board: HTMLElement, round: LiveRound): string | undefined {
  const app = board.closest('.round__app');
  if (!app) return;
  const nodes = [...app.querySelectorAll('app > z7yx')];
  // A Black-to-move setup includes a printed ellipsis in White's first column.
  const moves =
    round.firstPly % 2 && nodes[0]?.textContent?.trim() === '…' ? nodes.slice(1) : nodes;
  const current = moves.findIndex((move) => move.classList.contains('a1t'));
  if (current < 0) {
    // On compact layouts the navigation controls can identify a verified native step.
    const navigation = app.querySelectorAll('bo3 button[data-ply]');
    if (navigation.length !== 4) return;
    const previous = navigation[1].getAttribute('data-ply');
    if (previous === '-') return round.initialFen;
    if (previous && /^\d+$/.test(previous)) {
      const ply = Number(previous) + 1;
      const next = navigation[2].getAttribute('data-ply');
      if (next === '-' || next === String(ply + 1)) return round.positions[ply - round.firstPly];
    }
    return;
  }
  if (current >= 4000) return;
  const sans: string[] = [];
  for (let index = 0; index <= current; index++) {
    const move = moves[index];
    const previous = move.previousElementSibling;
    const precedingPly = round.firstPly + index;
    const number = precedingPly % 2 === 0 ? previous : previous?.previousElementSibling;
    if (
      number?.localName !== 'qzm' ||
      Number(number.textContent) !== Math.floor(precedingPly / 2) + 1
    )
      return;
    // Draw-offer markers are separate child elements. The SAN is direct text.
    const san = [...move.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent)
      .join('')
      .trim();
    if (!san) return;
    sans.push(san);
  }
  const line = sans.join(' ');
  const cached = roundPositions.get(board);
  if (cached?.initialFen === round.initialFen && cached.line === line) return cached.fen;
  if (sans.length <= round.sans.length && sans.every((san, index) => san === round.sans[index]))
    return round.positions[sans.length];
  let fen: string | undefined;
  try {
    const game = new Chess(round.initialFen);
    for (const san of sans) game.move(san, { strict: true });
    fen = game.fen();
  } catch {
    // A partial or malformed move list cannot supply a position.
  }
  roundPositions.set(board, { initialFen: round.initialFen, line, fen });
  return fen;
}

/** The page removes its initial game JSON during hydration. Retain validated chess data only. */
export function captureLichessGame(doc: Document, url: URL, signal: AbortSignal) {
  let game:
    | CompletedReplay
    | LiveRound
    | PuzzleRoot
    | StormPositions
    | { kind: 'variant'; id: string; variant: string }
    | undefined;
  if (url.hostname !== 'lichess.org') return () => undefined;
  let capturedPath: string;
  const parsed = new WeakMap<Element, string>();
  const capture = (script: Element | null) => {
    if (!script?.matches('script#page-init-data[type="application/json"]')) return;
    const path = doc.location.pathname;
    if (parsed.get(script) === path) return;
    const puzzle = isLichessPuzzlePath(path);
    const id = puzzle ? undefined : lichessPlayerGameId(path) || lichessGameId(path);
    const tv = /^\/tv(?:\/([a-zA-Z]+))?\/?$/.exec(path);
    if ((!id && !tv && !puzzle) || path === '/analysis') return;
    const text = script.textContent;
    if (!text || text.length > 1500000) return;
    try {
      const page = JSON.parse(text) as {
        mode?: string;
        cfg?: { data?: GamePageData };
        data?: GamePageData;
        puzzles?: unknown;
      };
      const data = page.mode === 'replay' ? page.cfg?.data : page.data;
      if (id && data?.game?.id !== id) return;
      game = undefined;
      capturedPath = path;
      const variant = data?.game?.variant?.key;
      if (id && variant && !['standard', 'fromPosition'].includes(variant)) {
        game = { kind: 'variant', id, variant };
      } else if (/^\/storm\/?$/.test(path)) {
        game = parseStorm(page.puzzles);
      } else if (puzzle) {
        game = parsePuzzle(page.data);
      } else if (id) {
        game = page.mode === 'replay' ? parseReplay(page.cfg?.data, id) : parseRound(page.data, id);
      } else if (tv && page.data?.tv?.channel) {
        const channel = page.data.tv.channel;
        const watchedId = page.data.game?.id;
        if (watchedId && /^[a-zA-Z0-9]{8}$/.test(watchedId) && (!tv[1] || tv[1] === channel))
          game =
            variant && !['standard', 'fromPosition'].includes(variant)
              ? { kind: 'variant', id: watchedId, variant }
              : parseRound(page.data, watchedId);
      }
      parsed.set(script, path);
    } catch {
      // Partial or invalid page data cannot establish a position.
    }
  };
  const observer = new MutationObserver((records) => {
    // The site can replace its board within one document and remove the new JSON in the same turn.
    for (const { removedNodes } of records)
      for (const node of removedNodes) if (node instanceof HTMLScriptElement) capture(node);
    capture(doc.getElementById('page-init-data'));
  });
  capture(doc.getElementById('page-init-data'));
  observer.observe(doc, { childList: true, subtree: true });
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  return () => (capturedPath === doc.location.pathname ? game : undefined);
}
