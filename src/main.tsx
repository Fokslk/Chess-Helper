import { PrivacyLink } from './ui/PrivacyLink';
import { HintSettings } from './ui/HintSettings';
import { Practice } from './ui/Practice';
import { PracticeController, type PracticeState } from './training/controller';
import { Intelligence } from './ui/Intelligence';
import { Evaluation } from './ui/Evaluation';
import { EnginePicker } from './ui/EnginePicker';
import { AssetManager } from './ui/AssetManager';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Chess } from 'chess.js';
import { initialGame, importPosition, sanLine, type GameState } from './chess/game';
import { CopyText } from './ui/CopyText';
import { StudyLibrary, useStudyLibrary } from './ui/StudyLibrary';
import {
  defaults,
  loadSettings,
  saveSettings,
  saveGame,
  restoreGame,
  clearGames,
} from './settings/storage';
import { StockfishEngine } from './engine/stockfish';
import { installedAssets, storeRelease } from './engine/assets';
import { effectiveEngine, engines, maia3 } from './engine/catalog';
import { usePrediction } from './training/use-prediction';
import { profiles, searchBudget } from './engine/performance';
import { GameReview, type ReviewStart } from './ui/CompletedReview';
import { gameRequest } from './review/client';
import type { GameRecord } from './review/record';
import { classify, formatScore, whiteScore } from './analysis/classification';
import type {
  Analysis,
  EngineDiagnostics,
  EngineStatus,
  PageContext,
  ReviewEntry,
  Settings,
} from './types';
import { Board } from './ui/Board';
import { Icon, Mark, Range, Toggle } from './ui/components';
import { Variations } from './ui/Variations';
import { FloatingPanel } from './ui/FloatingPanel';
import { DiscordLink } from './ui/DiscordLink';
import { effectivePlaystyle, playstylePick } from './training/playstyles';
import { StudyExtras, useStudyExtras } from './ui/StudyExtras';
import { PlaystyleControl, StudySwitch } from './ui/StudyControls';
import { installedBuild } from './runtime/lifetime';
import { detachedSource } from './runtime/detached';
import { streamerKey, streamerModeFrom } from './settings/streamer';
import './style.css';
import './ui/training.css';
const parameters = new URLSearchParams(location.search);
const embedded = window.parent !== window || parameters.has('embedded');
const detached = !embedded && parameters.has('detached');
const sourceTabId = detached ? detachedSource(parameters.get('source')) : undefined;
const panelMode = embedded || detached;
const example =
  '[Event "Opera Game"]\n[White "Paul Morphy"]\n[Black "Duke Karl / Count Isouard"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0';
const sectionNames = ['Overview', 'Analysis', 'Engine', 'Appearance', 'Settings'] as const;
type Section = (typeof sectionNames)[number];
const sectionInfo: Record<Section, { label: string; hint: string; icon: string }> = {
  Overview: { label: 'Overview', hint: 'Board & quick start', icon: 'overview' },
  Analysis: { label: 'Analysis', hint: 'Lines, evaluation & review', icon: 'analysis' },
  Engine: { label: 'Engines', hint: 'Stockfish, Maia & assets', icon: 'engine' },
  Appearance: { label: 'Display', hint: 'Board, arrows & layout', icon: 'appearance' },
  Settings: { label: 'Settings', hint: 'Sites, shortcuts & privacy', icon: 'settings' },
};
const navGroups: { title: string; items: Section[] }[] = [
  { title: 'ANALYZE', items: ['Overview', 'Analysis'] },
  { title: 'CONFIGURE', items: ['Engine', 'Appearance'] },
  { title: 'SYSTEM', items: ['Settings'] },
];
function useStreamerMode() {
  const [streamer, setStreamer] = useState(false);
  useEffect(() => {
    if (!globalThis.chrome?.storage) return;
    let alive = true;
    void chrome.storage.local.get(streamerKey).then((result) => {
      if (alive) setStreamer(streamerModeFrom(result[streamerKey]));
    });
    const onChange: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (
      changes,
      area,
    ) => {
      if (area === 'local' && changes[streamerKey])
        setStreamer(streamerModeFrom(changes[streamerKey].newValue));
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => {
      alive = false;
      chrome.storage.onChanged.removeListener(onChange);
    };
  }, []);
  return streamer;
}

function App() {
  const practice = useRef<PracticeController>(undefined);
  if (!practice.current) practice.current = new PracticeController();
  const [practiceState, setPracticeState] = useState<PracticeState>();
  const practiceActive = practiceState?.state === 'running' || practiceState?.state === 'paused';
  const [storedSettings, setSettings] = useState<Settings>(defaults);
  const settings = useMemo<Settings>(
    () => ({
      ...storedSettings,
      humanModelId: 'maia3',
      engineId: effectiveEngine(storedSettings.engineId),
      multiPv: Math.min(6, storedSettings.multiPv),
      playstyle: effectivePlaystyle(storedSettings.playstyle),
      arrowColor: defaults.arrowColor,
      secondaryColor: defaults.secondaryColor,
    }),
    [storedSettings],
  );
  const updateSettings = (next: Settings) => {
    // Apply only edits made by this control.
    const changes = Object.fromEntries(
      Object.entries(next).filter(([key, value]) => value !== settings[key as keyof Settings]),
    ) as Partial<Settings>;
    setSettings((previous) => ({ ...previous, ...changes }));
  };
  const [loaded, setLoaded] = useState(false);
  const [section, setSection] = useState<Section>(
    location.hash === '#settings' ? 'Settings' : 'Overview',
  );
  const [game, setGame] = useState<GameState>(() => {
    const saved = !panelMode && parameters.get('position');
    if (saved && saved.length < 150) {
      try {
        return importPosition(saved);
      } catch {
        /* Fall back to the starting position. */
      }
    }
    return initialGame();
  });
  const [ply, setPly] = useState(0);
  const [side, setSide] = useState<'white' | 'black'>('white');
  const [analysis, setAnalysis] = useState<Analysis>();
  const [status, setStatus] = useState<EngineStatus>('off');
  const [engineDiagnostics, setEngineDiagnostics] = useState<EngineDiagnostics>({
    initialized: false,
    search: 'idle',
    lastResponse: '',
    maxThreads: 1,
  });
  const [engineVersion, setEngineVersion] = useState(0);
  const evaluated = useRef(new Map<string, Analysis>());
  const evaluatedScope = useRef('');
  const [error, setError] = useState('');
  const [context, setContext] = useState<PageContext>({
    allowed: false,
    reason: 'Verifying page context…',
    platform: 'unknown',
    orientation: 'white',
  });
  const [importOpen, setImportOpen] = useState(false);
  const [input, setInput] = useState('');
  const [review, setReview] = useState<Pick<ReviewEntry, 'ply' | 'quality'>[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewStart, setReviewStart] = useState<ReviewStart>();
  const [notice, setNotice] = useState('');
  const [annotation, setAnnotation] = useState<{ fen: string; square: string; label: string }>();
  const engine = useRef<StockfishEngine>(undefined);
  const generation = useRef(0);
  const [backgroundSuspended, setBackgroundSuspended] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      clearTimeout(timer);
      if (!document.hidden && (!panelMode || detached || context.activeTab !== false))
        setBackgroundSuspended(false);
      else
        timer = setTimeout(
          () => setBackgroundSuspended(true),
          profiles[settings.performanceProfile].idleMs,
        );
    };
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [settings.performanceProfile, context.activeTab]);
  const budget = searchBudget(
    settings.performanceProfile,
    settings.depth,
    settings.threads,
    settings.hashMb,
  );
  const streamer = useStreamerMode();
  const [hostDetached, setHostDetached] = useState(embedded && parameters.has('host-detached'));
  useEffect(() => {
    if (!embedded) return;
    const update = (event: MessageEvent) => {
      if (event.source !== parent || event.data?.type !== 'aca-host-detached') return;
      setHostDetached(event.data.detached === true);
    };
    window.addEventListener('message', update);
    return () => window.removeEventListener('message', update);
  }, []);
  useEffect(() => {
    if (!detached || !sourceTabId || !globalThis.chrome?.windows) return;
    let alive = true;
    const place = async () => {
      try {
        const geometry = await chrome.runtime.sendMessage({
          type: 'aca-detached-geometry',
          targetTabId: sourceTabId,
        });
        if (!alive || !geometry?.ok || !geometry.source) return;
        const own = await chrome.windows.getCurrent();
        if (!alive || own.id === undefined) return;
        const width = own.width ?? 460;
        const height = own.height ?? 800;
        const screen = window.screen as Screen & { availLeft?: number; availTop?: number };
        const screenLeft = screen.availLeft ?? 0;
        const screenTop = screen.availTop ?? 0;
        const screenRight = screenLeft + screen.availWidth;
        const screenBottom = screenTop + screen.availHeight;
        const gap = 12;
        let left = geometry.source.left + geometry.source.width + gap;
        if (left + width > screenRight) left = geometry.source.left - width - gap;
        if (left < screenLeft)
          left = Math.min(
            screenRight - width,
            geometry.source.left + geometry.source.width - width - gap,
          );
        left = Math.max(screenLeft, left);
        let top = geometry.source.top + gap;
        top = Math.max(screenTop, Math.min(screenBottom - height, top));
        if (left !== own.left || top !== own.top)
          await chrome.windows.update(own.id, { left, top });
      } catch {
        // A stale tab or a denied move leaves the popup at Chrome's default position.
      }
    };
    void place();
    return () => {
      alive = false;
    };
  }, []);
  const available =
    loaded &&
    !hostDetached &&
    !backgroundSuspended &&
    (!panelMode || context.allowed || !!context.settlingFen);
  const enabled = available && settings.enabled && !streamer;
  const humanMode = settings.analysisMode === 'human';
  const objective = settings.analysisMode !== 'human' || settings.humanComparison;
  const objectiveAvailable = available && objective;
  const objectiveEnabled = enabled && objective;
  practice.current.onChange = (state) => {
    setPracticeState(state);
    if (state.state === 'finished' && state.gameId && state.moves.length)
      void gameRequest<GameRecord>('add', {
        pgn: state.pgn,
        source: 'practice',
        siteId: state.gameId,
        expectedPlies: state.moves.length,
      }).catch(() =>
        setNotice('Could not save this completed practice game. Its PGN is still available.'),
      );
    setGame({
      positions: state.positions,
      moves: state.moves,
      pgn: state.pgn,
      headers: new Chess(state.fen).getHeaders(),
      completed: state.state === 'finished',
    });
    setPly(state.positions.length - 1);
  };
  useEffect(() => () => practice.current?.dispose(), []);
  const fen = panelMode
    ? context.settlingFen || context.fen || initialGame().positions[0]
    : game.positions[ply];
  const workspaceLibrary = useStudyLibrary(!panelMode ? fen : undefined);
  const scope =
    [settings.engineId, budget.depth, budget.hashMb, budget.threads, settings.multiPv].join(':') +
    '|';
  const validAnalysis =
    objective &&
    evaluatedScope.current === scope &&
    analysis?.fen === fen &&
    enabled &&
    (!panelMode || context.allowed)
      ? { ...analysis, annotation: annotation?.fen === fen ? annotation : undefined }
      : undefined;
  const stylePick =
    !panelMode && settings.analysisMode === 'style'
      ? playstylePick(validAnalysis, settings.playstyle)
      : undefined;
  const studyFen = !backgroundSuspended
    ? panelMode
      ? context.allowed
        ? context.fen
        : undefined
      : fen
    : undefined;
  const study = useStudyExtras(studyFen, settings);
  const history = !panelMode
    ? game.positions.slice(Math.max(0, ply - 7), ply + 1)
    : context.previous && context.fen
      ? [context.previous.fen, context.fen]
      : [];
  const prediction = usePrediction(
    panelMode ? (context.allowed ? context.fen : undefined) : fen,
    settings.humanRating,
    history,
    humanMode && enabled && (!panelMode || context.allowed),
  );
  const humanMoves = prediction.result?.moves.slice(0, settings.multiPv);
  const clearAnalysis = () => {
    evaluated.current.clear();
    setAnalysis(undefined);
    setEngineVersion((version) => version + 1);
    prediction.retry();
  };
  const overlayAnalysis = useMemo(() => {
    const openingMoves = humanMode ? undefined : study.opening?.result?.m.map(([move]) => move);
    if (validAnalysis?.fen === studyFen && validAnalysis)
      return { ...validAnalysis, openingMoves, humanMoves };
    if (validAnalysis) return validAnalysis;
    if (studyFen && (openingMoves?.length || humanMoves?.length))
      return { fen: studyFen, variations: [], openingMoves, humanMoves };
  }, [validAnalysis, studyFen, study.opening, humanMode, humanMoves]);
  const patch = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    updateSettings({ ...settings, [key]: value });
  useEffect(() => {
    void loadSettings()
      .then((s) => {
        setSettings(s);
        setLoaded(true);
      })
      .catch(() => {
        setLoaded(true);
        setError('Preferences could not be loaded.');
      });
  }, []);
  useEffect(() => {
    if (loaded)
      void saveSettings(storedSettings).catch(() => setError('Preferences could not be saved.'));
  }, [storedSettings, loaded]);
  useEffect(() => {
    if (!globalThis.chrome?.storage) return;
    const listener = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (changes.preferences)
        void loadSettings().then((s) =>
          setSettings((old) => (JSON.stringify(old) === JSON.stringify(s) ? old : s)),
        );
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, []);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme =
        settings.theme === 'system' ? (media.matches ? 'dark' : 'light') : settings.theme;
      document.documentElement.dataset.density = settings.density;
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [settings.theme, settings.density]);
  const invalidateBoardAnalysis = useCallback(() => {
    const instance = engine.current;
    if (!instance) return;
    engine.current = undefined;
    generation.current++;
    instance.dispose();
    setAnalysis(undefined);
    // React can coalesce an unavailable board and its recovery into one render.
    setEngineVersion((version) => version + 1);
  }, []);
  useEffect(() => {
    if (!panelMode || !globalThis.chrome?.runtime) return;
    let alive = true,
      pending = false;
    const check = async () => {
      if (pending) return;
      pending = true;
      try {
        let c: PageContext | undefined = await chrome.runtime.sendMessage({
          type: 'aca-context',
          ...(detached && sourceTabId ? { targetTabId: sourceTabId } : {}),
        });
        if (c && c.platform !== 'unknown' && c.build !== installedBuild)
          c = {
            allowed: false,
            reason: 'Older page integration detected. Refresh this website tab when ready.',
            build: c.build,
            platform: c.platform,
            orientation: c.orientation,
            panel: c.panel,
          };
        if (alive && c) {
          setContext((old) => (JSON.stringify(old) === JSON.stringify(c) ? old : c));
          if (!c.allowed && !c.settlingFen) invalidateBoardAnalysis();
        }
      } catch {
        if (alive)
          setContext({
            allowed: false,
            reason: 'Board connection lost. Waiting for the page integration.',
            platform: 'unknown',
            orientation: 'white',
          });
      } finally {
        pending = false;
      }
    };
    void check();
    const timer = setInterval(() => void check(), 250);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [invalidateBoardAnalysis]);
  useEffect(() => {
    if (!embedded) return;
    const boardUnavailable = (event: MessageEvent) => {
      if (event.source !== parent || event.data?.type !== 'aca-board-unavailable') return;
      invalidateBoardAnalysis();
      setContext((c) => ({
        ...c,
        allowed: false,
        fen: undefined,
        settlingFen: undefined,
        reason: 'Rechecking board position…',
      }));
    };
    window.addEventListener('message', boardUnavailable);
    return () => window.removeEventListener('message', boardUnavailable);
  }, [invalidateBoardAnalysis]);
  useEffect(() => {
    if (!objectiveAvailable) {
      generation.current++;
      engine.current?.dispose();
      engine.current = undefined;
      setStatus('off');
      setEngineDiagnostics((d) => ({ ...d, initialized: false, search: 'idle', error: undefined }));
      setAnalysis(undefined);
      return;
    }
    const instance = new StockfishEngine(settings.engineId);
    setError('');
    instance.onDiagnostics = setEngineDiagnostics;
    engine.current = instance;
    instance.onStatus = (s, message) => {
      setStatus(s);
      if (s === 'error') setAnalysis(undefined);
      if (message) setError(message);
    };
    let active = true;
    if (objectiveEnabled)
      void instance.init().catch((e) => {
        if (active && e.name !== 'AbortError') {
          setError(String(e.message));
          setStatus('error');
        }
      });
    return () => {
      active = false;
      generation.current++;
      instance.dispose();
      if (engine.current === instance) engine.current = undefined;
    };
  }, [objectiveAvailable, engineVersion, settings.engineId]);
  useEffect(() => {
    if (!objectiveEnabled || !engine.current) {
      engine.current?.stop();
      setAnalysis(undefined);
      return;
    }
    const id = ++generation.current;
    const instance = engine.current;
    instance.stop();
    evaluatedScope.current = scope;
    setAnalysis(evaluated.current.get(scope + fen));
    const reviewed = !panelMode ? review.find((r) => r.ply === ply) : undefined;
    if (reviewed && ply > 0) {
      const m = new Chess(game.positions[ply - 1]).move(game.moves[ply - 1]);
      setAnnotation({ fen, square: m.to, label: reviewed.quality });
    } else setAnnotation(undefined);
    const timer = setTimeout(() => {
      void instance
        .analyze(fen, { ...settings, ...budget }, (a) => {
          if (id !== generation.current) return;
          setAnalysis(a);
          const previous = panelMode
            ? context.previous
            : ply > 0
              ? { fen: game.positions[ply - 1], san: game.moves[ply - 1] }
              : undefined;
          const before = previous ? evaluated.current.get(scope + previous.fen) : undefined;
          evaluated.current.set(scope + fen, a);
          if (evaluated.current.size > 96)
            evaluated.current.delete(evaluated.current.keys().next().value!);
          if (previous && before?.variations[0] && a.variations[0]) {
            const c = new Chess(previous.fen),
              m = c.move(previous.san);
            if (c.fen() === fen) {
              const sign = previous.fen.split(' ')[1] === 'w' ? 1 : -1;
              const after = new Chess(fen).isCheckmate()
                ? fen.split(' ')[1] === 'w'
                  ? -100000
                  : 100000
                : whiteScore(a.variations[0]);
              setAnnotation({
                fen,
                square: m.to,
                label: classify(
                  Math.max(0, (whiteScore(before.variations[0]) - after) * sign),
                  before.bestMove === m.from + m.to + (m.promotion || ''),
                ),
              });
            }
          }
        })
        .then((a) => {
          if (id === generation.current) setAnalysis(a);
        })
        .catch((e) => {
          if (id === generation.current && e.name !== 'AbortError') setError(e.message);
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      generation.current++;
      instance.stop();
    };
  }, [
    fen,
    objectiveEnabled,
    budget.depth,
    budget.hashMb,
    budget.threads,
    settings.engineId,
    settings.multiPv,
    engineVersion,
  ]);
  useEffect(() => {
    if (!embedded || hostDetached || !globalThis.chrome?.runtime) return;
    const send = async () => {
      try {
        await chrome.runtime.sendMessage({
          type: 'aca-overlay',
          analysis: overlayAnalysis,
        });
      } catch {
        // An extension reload can invalidate the iframe's API before the host removes it.
        // The host expires any packet it cannot refresh.
      }
    };
    void send();
    const t = setInterval(() => void send(), 1000);
    return () => clearInterval(t);
  }, [overlayAnalysis, context.allowed, hostDetached]);
  const importText = (text: string) => {
    try {
      const next = importPosition(text);
      setReview([]);
      setGame(next);
      setPly(next.positions.length - 1);
      setImportOpen(false);
      setError('');
      void saveGame(next.pgn).catch(() => setError('Game imported, but local saving failed.'));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const move = (from: string, to: string, promotion: string) => {
    if (practiceActive) {
      practice.current?.humanMove(from, to, promotion);
      return;
    }
    try {
      const c = new Chess(fen);
      const m = c.move({ from, to, promotion });
      if (!m) return;
      const positions = [...game.positions.slice(0, ply + 1), c.fen()];
      const moves = [...game.moves.slice(0, ply), m.san];
      const full = new Chess(positions[0]);
      for (const san of moves) full.move(san);
      setGame({
        positions,
        moves,
        pgn: full.pgn(),
        headers: full.getHeaders(),
        completed: full.isGameOver(),
      });
      setPly(ply + 1);
      setReview([]);
    } catch {
      setError('That move is not legal in this position.');
    }
  };
  const startReview = (current = false) => {
    setReviewStart(current && game.completed ? { pgn: game.pgn, nonce: Date.now() } : undefined);
    setReviewOpen(true);
  };
  const openFull = (fen?: string) => {
    if (globalThis.chrome?.tabs) {
      const url = new URL(chrome.runtime.getURL('index.html'));
      if (fen) url.searchParams.set('position', fen);
      void chrome.tabs.create({ url: url.href });
    } else window.open('./index.html', '_blank');
  };
  const currentReview = review.find((r) => r.ply === ply);
  const controls = (
    <>
      <button
        className={`icon-button ${settings.arrows ? 'selected-button' : ''}`}
        title="Toggle best-move arrows"
        aria-label="Toggle arrows"
        onClick={() => patch('arrows', !settings.arrows)}
      >
        <Icon name="arrow" />
      </button>
      <button
        className="icon-button"
        title="Flip board orientation"
        aria-label="Flip board"
        onClick={() => setSide(side === 'white' ? 'black' : 'white')}
      >
        <Icon name="flip" />
      </button>
      <button
        className="icon-button"
        title="Import FEN or PGN"
        aria-label="Import FEN or PGN"
        onClick={() => setImportOpen(true)}
      >
        <Icon name="import" />
      </button>
    </>
  );
  const engineState = (
    <span className={`status-badge ${status}`}>
      <i />
      {panelMode && !context.allowed
        ? 'Engine off'
        : enabled && humanMode && !objective
          ? prediction.result
            ? 'Human model ready'
            : prediction.error
              ? 'Human model error'
              : 'Loading Human model'
          : !enabled
            ? 'Paused'
            : status === 'analyzing'
              ? 'Analyzing'
              : status === 'ready'
                ? 'Engine ready'
                : status === 'loading'
                  ? 'Loading engine'
                  : status === 'error'
                    ? 'Engine error'
                    : 'Starting'}
    </span>
  );
  const quick = (
    <div className="quick-controls">
      <label>
        Depth
        <select
          aria-label="Quick analysis depth"
          value={settings.depth}
          onChange={(e) => patch('depth', Number(e.target.value))}
        >
          {[...new Set([8, 12, 16, 20, 24, settings.depth])]
            .sort((a, b) => a - b)
            .map((v) => (
              <option key={v} value={v}>
                {v || 'Unlimited'}
              </option>
            ))}
        </select>
      </label>
      <label>
        Lines
        <select
          aria-label="Quick MultiPV"
          value={settings.multiPv}
          onChange={(e) => patch('multiPv', Number(e.target.value))}
        >
          {[1, 2, 3, 4, 5, 6].map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <button
        className={settings.enabled ? 'soft-button' : 'primary'}
        onClick={() => patch('enabled', !settings.enabled)}
        title="Enable or pause local analysis"
      >
        <Icon name={settings.enabled ? 'pause' : 'play'} size={15} />
        {settings.enabled ? 'Pause' : 'Analyze'}
      </button>
    </div>
  );
  if (panelMode)
    return (
      <FloatingPanel
        detached={detached}
        context={detached ? { ...context, panelViewport: undefined } : context}
        settings={settings}
        streamer={streamer}
        study={study}
        searchDepth={budget.depth}
        human={prediction}
        hasHumanHistory={history.length > 1}
        clearAnalysis={clearAnalysis}
        backgroundSuspended={backgroundSuspended}
        engineState={engineState}
        engineDiagnostics={engineDiagnostics}
        onRetry={() => setEngineVersion((v) => v + 1)}
        error={error}
        onSettings={updateSettings}
        onWorkspace={openFull}
      />
    );
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <Mark />
          <div>
            <b>Chess Helper</b>
            <span>LOCAL CHESS STUDY</span>
          </div>
        </div>
        <nav aria-label="Main navigation">
          {navGroups.map((group) => (
            <div className="nav-group" key={group.title}>
              <div className="nav-label">{group.title}</div>
              {group.items.map((name) => {
                const item = sectionInfo[name];
                return (
                  <button
                    key={name}
                    className={section === name ? 'active' : ''}
                    title={item.label}
                    aria-current={section === name ? 'page' : undefined}
                    onClick={() => {
                      setSection(name);
                      location.hash = name.toLowerCase();
                    }}
                  >
                    <Icon name={item.icon} />
                    <span className="nav-text">
                      <b>{item.label}</b>
                      <small>{item.hint}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-card">
            <Icon name="shield" />
            <b>Yours. Entirely.</b>
            <p>Local analysis stays on your device. No account required.</p>
            <span>
              <i />
              100% local analysis
            </span>
          </div>
          <div className="version">
            VERSION {chrome.runtime.getManifest().version}
            <span>Stage 02</span>
          </div>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <span>
            Workspace <span className="crumb">/</span> <b>{sectionInfo[section].label}</b>
          </span>
          <div className="topbar-right">
            <span className="local-chip">
              <Icon name="shield" size={14} />
              Local engine
            </span>
          </div>
        </header>
        <div className="page">
          <div className="panel-actions">
            <StudyLibrary
              fen={fen}
              opening={study.opening?.result?.n?.[1]}
              state={workspaceLibrary}
              open={openFull}
            />
            <CopyText label="Copy PGN" value={game.pgn} />
          </div>
          <div className="page-title">
            <div>
              <div className="eyebrow">YOUR PERSONAL CHESS LAB</div>
              <h1>
                {section === 'Overview'
                  ? 'A better move starts here.'
                  : section === 'Analysis'
                    ? 'See the position clearly.'
                    : section === 'Engine'
                      ? 'Power, on your terms.'
                      : section === 'Appearance'
                        ? 'Make the board yours.'
                        : 'Your workspace. Your rules.'}
              </h1>
              <p>
                {section === 'Overview'
                  ? 'Analyze smarter. Play better. Everything happens on your device.'
                  : section === 'Analysis'
                    ? 'Explore variations, review decisions, and understand every move.'
                    : section === 'Engine'
                      ? 'Fine-tune your bundled Stockfish engine for the way you study.'
                      : section === 'Appearance'
                        ? 'A clear view, from either side of the board.'
                        : 'Private by design. Simple to manage.'}
              </p>
            </div>
            {(section === 'Overview' || section === 'Analysis') && (
              <button className="primary" onClick={() => setImportOpen(true)}>
                <Icon name="import" size={17} />
                Import game
              </button>
            )}
          </div>
          {error && (
            <div className="error" role="alert">
              {error}
              <button className="icon-button" title="Dismiss error" onClick={() => setError('')}>
                ×
              </button>
            </div>
          )}
          {notice && (
            <div className="notice" role="status">
              {notice}
              <button className="icon-button" title="Dismiss notice" onClick={() => setNotice('')}>
                ×
              </button>
            </div>
          )}
          {(section === 'Overview' || section === 'Analysis') && (
            <>
              <div className="summary-strip">
                <div>
                  {engineState}
                  <small>
                    {objective ? engines[settings.engineId].name : maia3.name}
                  </small>
                </div>
                <div>
                  <span className="summary-label">ANALYSIS CONTEXT</span>
                  <b>Standalone practice board</b>
                </div>
                <div>
                  <span className="summary-label">MAXIMUM DEPTH</span>
                  <b>{settings.depth || 'Unlimited'}</b>
                </div>
                <div>{quick}</div>
              </div>
              <div className="analysis-layout">
                <section className="board-card card">
                  <div className="card-header">
                    <div>
                      <h2>Analysis board</h2>
                      <span>
                        {game.headers.White && game.headers.White !== '?'
                          ? `${game.headers.White} · ${game.headers.Black || 'Black'}`
                          : 'Explore any position'}
                      </span>
                    </div>
                    <div className="toolbar">{controls}</div>
                  </div>
                  <Board
                    fen={fen}
                    side={side}
                    analysis={overlayAnalysis}
                    settings={settings}
                    onMove={move}
                    locked={practiceActive && !practice.current?.humanTurn}
                  />
                  <PlaystyleControl
                    value={settings.playstyle}
                    onChange={(value) => patch('playstyle', value)}
                  />
                  {stylePick && (
                    <p className="panel-note">
                      <b>{settings.playstyle} pick</b> · {stylePick.san} ·{' '}
                      {formatScore(stylePick.row)}
                    </p>
                  )}
                  <Practice
                    controller={practice.current!}
                    state={practiceState}
                    fen={fen}
                    settings={settings}
                  />
                  <div className="navigation">
                    <button
                      aria-label="First position"
                      title="First position"
                      onClick={() => setPly(0)}
                      disabled={!ply || practiceActive}
                    >
                      |‹
                    </button>
                    <button
                      aria-label="Previous move"
                      title="Previous move"
                      onClick={() => setPly(Math.max(0, ply - 1))}
                      disabled={!ply}
                    >
                      ‹
                    </button>
                    <span>
                      {ply
                        ? `Move ${Math.ceil(ply / 2)} · ${ply % 2 ? 'White' : 'Black'}`
                        : 'Starting position'}
                    </span>
                    <button
                      aria-label="Next move"
                      title="Next move"
                      onClick={() => setPly(Math.min(game.moves.length, ply + 1))}
                      disabled={ply === game.moves.length || practiceActive}
                    >
                      ›
                    </button>
                    <button
                      aria-label="Last position"
                      title="Last position"
                      onClick={() => setPly(game.moves.length)}
                      disabled={ply === game.moves.length}
                    >
                      ›|
                    </button>
                  </div>
                  <details className="fen-details">
                    <summary>Position FEN</summary>
                    <input
                      aria-label="Current FEN"
                      value={fen}
                      readOnly
                      onFocus={(e) => e.target.select()}
                    />
                  </details>
                </section>
                <div className="analysis-right">
                  <section className="card evaluation-card">
                    {humanMode && (
                      <Intelligence

                        fen={fen}
                        prediction={prediction}
                        hasHistory={history.length > 1}
                        settings={settings}
                        onSettings={updateSettings}
                        hideSelector
                      />
                    )}
                    {objective && (
                      <>
                        <div className="card-header">
                          <h2>
                            {practiceActive
                              ? 'Full-strength objective evaluation'
                              : 'Position evaluation'}
                          </h2>
                          <span className="tiny-chip">WHITE POV</span>
                        </div>
                        <div className="score-row">
                          <Evaluation
                            testId="evaluation"
                            value={validAnalysis?.variations[0]}
                            settings={settings}
                            side={side}
                          />
                          <div>
                            <b>
                              {validAnalysis?.variations[0]?.mate === 0
                                ? 'Checkmate'
                                : validAnalysis?.variations[0]?.mate !== undefined
                                  ? 'Forced mate'
                                  : Math.abs(validAnalysis?.variations[0]?.cp || 0) < 50
                                    ? 'Balanced position'
                                    : (validAnalysis?.variations[0]?.cp || 0) > 0
                                      ? 'White has the edge'
                                      : 'Black has the edge'}
                            </b>
                            <span>
                              {validAnalysis?.variations[0]
                                ? `Depth ${validAnalysis.variations[0].depth} / ${settings.depth || '∞'}`
                                : status === 'loading'
                                  ? 'Initializing local WASM…'
                                  : enabled
                                    ? 'Evaluating position…'
                                    : 'Enable analysis to begin'}
                            </span>
                          </div>
                        </div>
                        <div className="section-divider" />
                        <div className="subheading">
                          RECOMMENDED LINES<span>MultiPV {settings.multiPv}</span>
                        </div>
                        <div className="study-quick">
                          <StudySwitch
                            label="Openings"
                            icon="book"
                            value={settings.openings}
                            onChange={() => patch('openings', !settings.openings)}
                            title="Show local book moves"
                          />
                          <StudySwitch
                            label="Lines"
                            icon="lines"
                            value={settings.showPv}
                            onChange={() => patch('showPv', !settings.showPv)}
                            title="Show variations"
                          />
                        </div>
                        <StudyExtras fen={studyFen} settings={settings} study={study} />
                        <Variations analysis={validAnalysis} settings={settings} side={side} />
                        <div className="engine-stats">
                          <span>
                            {validAnalysis?.variations[0]
                              ? `${Math.round(validAnalysis.variations[0].nps / 1000)}k nodes/s`
                              : 'Local computation'}
                          </span>
                          <span>{settings.hashMb} MB hash</span>
                        </div>
                      </>
                    )}
                  </section>
                  <section className="card history-card">
                    <div className="card-header">
                      <h2>Move history</h2>
                      {settings.quality && currentReview && (
                        <span className={`quality ${currentReview.quality.toLowerCase()}`}>
                          {currentReview.quality}
                        </span>
                      )}
                      <span className="muted">{game.moves.length} plies</span>
                    </div>
                    <div className="move-list">
                      {!game.moves.length ? (
                        <div className="empty-state">
                          <span className="empty-board">♟</span>Make a move or import a game.
                          <small>Your next discovery starts on the board.</small>
                        </div>
                      ) : (
                        Array.from({ length: Math.ceil(game.moves.length / 2) }, (_, i) => (
                          <div className="move-pair" key={i}>
                            <span>{i + 1}.</span>
                            {[i * 2, i * 2 + 1]
                              .filter((j) => j < game.moves.length)
                              .map((j) => {
                                const r = review.find((r) => r.ply === j + 1);
                                return (
                                  <button
                                    className={ply === j + 1 ? 'active' : ''}
                                    key={j}

                                    onClick={() => setPly(j + 1)}
                                  >
                                    {game.moves[j]}
                                    {settings.quality && r && (
                                      <small
                                        className={`quality-dot ${r.quality.toLowerCase()}`}
                                        title={r.quality}
                                      >
                                        {r.quality === 'Blunder'
                                          ? '??'
                                          : r.quality === 'Mistake'
                                            ? '?'
                                            : r.quality === 'Inaccuracy'
                                              ? '?!'
                                              : '•'}
                                      </small>
                                    )}
                                  </button>
                                );
                              })}
                          </div>
                        ))
                      )}
                    </div>
                    <div className="history-footer">
                      <span>{game.completed ? 'Completed game' : 'Local practice'}</span>
                      <button className="soft-button" onClick={() => startReview(game.completed)}>
                        Review game
                      </button>
                    </div>
                  </section>
                </div>
              </div>
              <section className="card evaluation-history">
                <div className="card-header">
                  <h2>Game Review</h2>
                  <button
                    className="soft-button"
                    onClick={() => (reviewOpen ? setReviewOpen(false) : startReview())}
                  >
                    {reviewOpen ? 'Close review' : 'Recent games'}
                  </button>
                </div>
                {reviewOpen && (
                  <GameReview
                    settings={settings}
                    start={reviewStart}
                    onReport={(entry, report) => {
                      if (
                        importPosition(entry.pgn).positions.join('|') === game.positions.join('|')
                      )
                        setReview(report.rows.map((r) => ({ ply: r.ply, quality: r.quality })));
                    }}
                  />
                )}
              </section>
            </>
          )}
          {section === 'Engine' && (
            <div className="settings-layout">
              <section className="card settings-card">
                <div className="card-header">
                  <h2>Engine configuration</h2>
                  <span className="tiny-chip">STOCKFISH 19 LITE</span>
                </div>
                <EnginePicker settings={settings} onChange={updateSettings} />
                <Intelligence

                  fen={fen}
                  prediction={prediction}
                  hasHistory={history.length > 1}
                  settings={settings}
                  onSettings={updateSettings}
                />
                <AssetManager clearAnalysis={clearAnalysis} />
                <Range
                  label="Maximum depth"
                  value={settings.depth}
                  min={0}
                  max={60}
                  onChange={(v) => patch('depth', v)}
                />
                <Range
                  label="Recommended variations"
                  value={settings.multiPv}
                  min={1}
                  max={6}
                  onChange={(v) => patch('multiPv', v)}
                />
                <Range
                  label="Hash memory"
                  value={settings.hashMb}
                  min={16}
                  max={256}
                  step={16}
                  unit=" MB"
                  onChange={(v) => patch('hashMb', v)}
                />
                <label className="setting-row">
                  <span>
                    <strong>Engine threads</strong>
                    <small>Single-threaded build for reliable extension compatibility.</small>
                  </span>
                  <select
                    aria-label="Engine threads"
                    disabled={engineDiagnostics.maxThreads === 1}
                    value={Math.min(settings.threads, engineDiagnostics.maxThreads)}
                    onChange={(e) => patch('threads', +e.target.value)}
                  >
                    {Array.from({ length: engineDiagnostics.maxThreads }, (_, i) => (
                      <option value={i + 1} key={i}>
                        {i + 1}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="help-text">
                  Analysis continues until paused or the optional maximum depth is reached (0 means
                  unlimited). Hash memory excludes the engine and WASM runtime.
                </p>
              </section>
              <aside className="card info-card">
                <Icon name="engine" size={32} />
                <h2>
                  Serious analysis.
                  <br />
                  Zero round trips.
                </h2>
                <p>
                  Stockfish 19 Lite runs as a local Web Worker. Its neural network and WebAssembly
                  are included in the extension.
                </p>
                {engineState}
                <div className="section-divider" />
                <p>
                  Lite uses a smaller network than full Stockfish. Move classifications are
                  estimates based on centipawn loss, not absolute judgments.
                </p>
              </aside>
            </div>
          )}
          {section === 'Appearance' && (
            <div className="settings-layout">
              <section className="card settings-card">
                <div className="card-header">
                  <h2>Interface & board overlay</h2>
                </div>
                <HintSettings settings={settings} onSettings={setSettings} />
                <label className="setting-row">
                  <strong>Evaluation perspective</strong>
                  <select
                    aria-label="Evaluation perspective"
                    value={settings.perspective}
                    onChange={(e) =>
                      patch('perspective', e.target.value as Settings['perspective'])
                    }
                  >
                    <option value="white">White</option>
                    <option value="player">Board player</option>
                  </select>
                </label>
                <label className="setting-row">
                  <span>
                    <strong>Color theme</strong>
                    <small>Keep your workspace comfortable.</small>
                  </span>
                  <select
                    aria-label="Color theme"
                    value={settings.theme}
                    onChange={(e) => patch('theme', e.target.value as Settings['theme'])}
                  >
                    <option value="dark">Espresso</option>
                    <option value="green">Forest green</option>
                    <option value="light">Light</option>
                    <option value="system">System</option>
                  </select>
                </label>
                <label className="setting-row">
                  <span>
                    <strong>Interface density</strong>
                  </span>
                  <select
                    aria-label="Interface density"
                    value={settings.density}
                    onChange={(e) => patch('density', e.target.value as Settings['density'])}
                  >
                    <option value="comfortable">Comfortable</option>
                    <option value="compact">Compact</option>
                  </select>
                </label>
                <Toggle
                  label="Recommended move arrows"
                  description="Show the first move from each principal variation."
                  value={settings.arrows}
                  onChange={(v) => patch('arrows', v)}
                />
                <Range
                  label="Arrow opacity"
                  value={Math.round(settings.opacity * 100)}
                  min={10}
                  max={100}
                  unit="%"
                  onChange={(v) => patch('opacity', v / 100)}
                />
                <Range
                  label="Arrow thickness"
                  value={settings.thickness}
                  min={4}
                  max={28}
                  onChange={(v) => patch('thickness', v)}
                />
                <Toggle
                  label="Numerical evaluation labels"
                  value={settings.labels}
                  onChange={(v) => patch('labels', v)}
                />
                <Toggle
                  label="Evaluation bar"
                  value={settings.evaluationBar}
                  onChange={(v) => patch('evaluationBar', v)}
                />
                <Toggle
                  label="Destination square highlights"
                  value={settings.highlights}
                  onChange={(v) => patch('highlights', v)}
                />
                <Toggle
                  label="Principal variation display"
                  value={settings.showPv}
                  onChange={(v) => patch('showPv', v)}
                />
                <Toggle
                  label="Move-quality indicators"
                  value={settings.quality}
                  onChange={(v) => patch('quality', v)}
                />
                <Range
                  label="Floating panel width"
                  value={settings.panelWidth}
                  min={260}
                  max={420}
                  unit=" px"
                  onChange={(v) => patch('panelWidth', v)}
                />
              </section>
              <div className="appearance-preview">
                <div className="card board-card">
                  <div className="card-header">
                    <h2>Live preview</h2>
                    <button
                      className="icon-button"
                      aria-label="Flip preview board"
                      title="Flip preview"
                      onClick={() => setSide(side === 'white' ? 'black' : 'white')}
                    >
                      <Icon name="flip" />
                    </button>
                  </div>
                  <Board fen={fen} side={side} settings={settings} analysis={validAnalysis} />
                </div>
                <p className="help-text">
                  The same overlay renderer powers your practice board and supported platform
                  boards. Overlay elements let clicks pass through.
                </p>
              </div>
            </div>
          )}
          {section === 'Settings' && (
            <div className="settings-layout">
              <div>
                <section className="card settings-card">
                  <div className="card-header">
                    <h2>Platform integrations</h2>
                    <Icon name="shield" />
                  </div>
                  <Toggle
                    label="Lichess"
                    description="Analyze verified chess positions on Lichess."
                    value={settings.lichess}
                    onChange={(v) => patch('lichess', v)}
                  />
                  <Toggle
                    label="Chess.com"
                    description="Analyze verified chess positions on Chess.com."
                    value={settings.chesscom}
                    onChange={(v) => patch('chesscom', v)}
                  />
                  <div className="fairplay-note">
                    <Icon name="shield" />
                    <p>
                      <b>Position validation is always on.</b> Analysis requires a complete legal
                      position that matches the visible pieces.
                    </p>
                  </div>
                </section>
                <section className="card settings-card">
                  <div className="card-header">
                    <h2>Local data</h2>
                    <span className="tiny-chip">THIS DEVICE ONLY</span>
                  </div>
                  <p>
                    <PrivacyLink />
                  </p>
                  <div className="setting-row">
                    <span>
                      <strong>Last imported game</strong>
                      <small>Stored in IndexedDB for you to reopen.</small>
                    </span>
                    <button
                      className="soft-button"
                      onClick={() =>
                        void restoreGame()
                          .then((pgn) => {
                            if (pgn) {
                              importText(pgn);
                              setSection('Analysis');
                            } else setNotice('No saved game yet. Import a PGN first.');
                          })
                          .catch(() => setError('Saved game could not be read.'))
                      }
                    >
                      Restore game
                    </button>
                  </div>
                  <div className="setting-row">
                    <span>
                      <strong>Export preferences</strong>
                      <small>A portable local backup.</small>
                    </span>
                    <button
                      className="soft-button"
                      onClick={() => {
                        const url = URL.createObjectURL(
                          new Blob([JSON.stringify(settings, null, 2)], {
                            type: 'application/json',
                          }),
                        );
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = 'chess-helper-preferences.json';
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(url), 1000);
                      }}
                    >
                      Export
                    </button>
                  </div>
                  <div className="setting-row">
                    <span>
                      <strong>Clear saved games</strong>
                      <small>Removes the imported game from this device.</small>
                    </span>
                    <button
                      className="danger-button"
                      onClick={() => {
                        if (confirm('Delete the saved local game?'))
                          void clearGames()
                            .then(() => setNotice('Saved games cleared.'))
                            .catch(() => setError('Could not clear saved games.'));
                      }}
                    >
                      Clear games
                    </button>
                  </div>
                  <div className="setting-row">
                    <span>
                      <strong>Reset preferences</strong>
                      <small>Restore the default appearance and engine settings.</small>
                    </span>
                    <button
                      className="soft-button"
                      onClick={() => {
                        setSettings({ ...defaults });
                        setNotice('Default preferences restored.');
                      }}
                    >
                      Reset
                    </button>
                  </div>
                </section>
              </div>
              <aside className="card info-card">
                <Mark />
                <h2>Chess Helper</h2>
                <p>Local chess analysis. No account, no cloud.</p>
                <dl>
                  <dt>Version</dt>
                  <dd>{chrome.runtime.getManifest().version}</dd>
                  <dt>Publisher</dt>
                  <dd>Fokslk</dd>
                  <dt>Based on</dt>
                  <dd>AI Chess Assist 0.3.3</dd>
                  <dt>Engine</dt>
                  <dd>Stockfish 19 Lite WASM</dd>
                  <dt>License</dt>
                  <dd>AGPL-3.0-or-later</dd>
                </dl>
                <div className="section-divider" />
                <h3>Private by default.</h3>
                <p>
                  Local tools need no account or network. Local storage permission is requested.
                  Site access is limited to the two supported platforms.
                </p>
                <a href="./licenses/THIRD_PARTY_NOTICES.txt" target="_blank" rel="noreferrer">
                  Open-source notices ↗
                </a>
              </aside>
            </div>
          )}
          <footer className="page-footer">
            <span>
              <Icon name="shield" size={14} />
              Private by design. Built for study.
            </span>
            <span>Chess Helper · based on AI Chess Assist</span>
          </footer>
        </div>
      </main>
      {importOpen && (
        <div className="modal-backdrop" onClick={() => setImportOpen(false)}>
          <section
            className="import-dialog card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-title"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setImportOpen(false);
              if (e.key === 'Tab') {
                const items = [
                  ...e.currentTarget.querySelectorAll<HTMLElement>('button,input,textarea'),
                ];
                const first = items[0],
                  last = items.at(-1);
                if (e.shiftKey && document.activeElement === first) {
                  e.preventDefault();
                  last?.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                  e.preventDefault();
                  first.focus();
                }
              }
            }}
          >
            <div className="card-header">
              <div>
                <h2 id="import-title">Bring a game to the board.</h2>
                <span>Paste FEN or PGN. Your game stays here.</span>
              </div>
              <button
                className="icon-button"
                aria-label="Close import"
                title="Close import"
                onClick={() => setImportOpen(false)}
              >
                <Icon name="close" />
              </button>
            </div>
            <textarea
              autoFocus
              aria-label="FEN or PGN input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={'FEN position or PGN game…\n\n[Event "My game"]\n1. e4 e5 2. Nf3 Nc6…'}
            />
            <div className="import-actions">
              <label className="soft-button file-button">
                <Icon name="import" size={16} />
                Open file
                <input
                  type="file"
                  accept=".pgn,.fen,.txt"
                  aria-label="Open PGN or FEN file"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f && f.size <= 500000) void f.text().then(setInput);
                    else if (f) setError('File is too large. Limit: 500 KB.');
                  }}
                />
              </label>
              <button className="text-button" onClick={() => setInput(example)}>
                Try the Opera Game
              </button>
              <button className="primary" onClick={() => importText(input)}>
                Import & analyze <Icon name="arrow" size={16} />
              </button>
            </div>
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
