import type { EngineId, HumanModelId } from './engine/catalog';
import type { PerformanceProfile } from './engine/performance';
import type { ShortcutBindings } from './settings/shortcuts';

export type Theme = 'dark' | 'green' | 'light' | 'system';
export type PanelSection = 'Engine' | 'Overlay' | 'Settings';
export interface PanelLayout {
  x: number | null;
  y: number;
  width: number;
  scale: number;
  height: number;
  visible: boolean;
  collapsed: boolean;
  expanded: boolean;
  docked: boolean;
  section: PanelSection;
}
export interface Settings {
  settingsRevision: number;
  theme: Theme;
  perspective: 'white' | 'player';
  overlayMode: 'arrows' | 'piece' | 'destination' | 'hidden';
  threats: boolean;
  openings: boolean;
  playstyle: string;
  engineId: EngineId;
  trainingElo: number;
  maximumStrength: boolean;
  style: number;
  analysisMode: 'engine' | 'human' | 'style';
  humanRating: number;
  humanModelId: HumanModelId;
  humanComparison: boolean;
  performanceProfile: PerformanceProfile;
  shortcuts: ShortcutBindings;
  enabled: boolean;
  depth: number;
  reviewDepth: number;
  diagnostics: boolean;
  threads: number;
  hashMb: number;
  multiPv: number;
  arrows: boolean;
  arrowColor: string;
  secondaryColor: string;
  opacity: number;
  thickness: number;
  labels: boolean;
  evaluationBar: boolean;
  highlights: boolean;
  showPv: boolean;
  quality: boolean;
  density: 'comfortable' | 'compact' | 'expanded';
  lichess: boolean;
  chesscom: boolean;
  panelWidth: number;
}
export interface Variation {
  rank: number;
  depth: number;
  cp?: number;
  mate?: number;
  moves: string[];
  nodes: number;
  nps: number;
  /** Terminal mate has no signed distance in UCI. Keep its winner separately. */
  winner?: 'white' | 'black';
}
export interface Analysis {
  fen: string;
  variations: Variation[];
  bestMove?: string;
  humanMoves?: { move: string; probability: number }[];
  openingMoves?: string[];
  trapMove?: string;
  annotation?: { square: string; label: string };
}
export type EngineStatus = 'off' | 'loading' | 'ready' | 'analyzing' | 'error';
export interface PageContext {
  reviewGame?: import('./review/observe').ReviewAvailability;
  allowed: boolean;
  reason: string;
  build?: string;
  platform: 'lichess' | 'chesscom' | 'unknown';
  fen?: string;
  settlingFen?: string;
  orientation: 'white' | 'black';
  pgn?: string;
  previous?: { fen: string; san: string };
  panel?: PanelLayout;
  panelViewport?: { width: number; height: number };
  activeTab?: boolean;
  diagnostics?: PositionDiagnostics;
}
export interface PositionDiagnostics {
  boardDetected: boolean;
  positionValid: boolean;
  source: string;
  detail: string;
  overlay: string;
  nativeError?: string;
  analysisFen?: string;
  failureStage?:
    'Board detection' | 'Piece recognition' | 'Position validation' | 'Board compatibility';
  boardState?: 'not-detected' | 'hidden' | 'pieces-unavailable' | 'recognized';
  boardLayout?: string;
  orientationSource?: string;
  positionState?:
    | 'missing-metadata'
    | 'invalid-metadata'
    | 'placement-mismatch'
    | 'ambiguous-history'
    | 'pieces-unavailable'
    | 'validated';
  contextKind?:
    | 'analysis'
    | 'practice'
    | 'study'
    | 'completed'
    | 'game-review'
    | 'master'
    | 'puzzle-training'
    | 'puzzle-review'
    | 'puzzle-challenge'
    | 'human-game'
    | 'broadcast'
    | 'board'
    | 'unsupported';
  availability?: 'available' | 'board-unsupported' | 'position-blocked' | 'integration-disabled';
  metadataSources?: string[];
  historyState?: 'absent' | 'replayed' | 'invalid' | 'unanchored';
  terminalResult?: boolean;
  completedPgn?: boolean;
}
export interface EngineDiagnostics {
  initialized: boolean;
  search: 'idle' | 'initializing' | 'searching' | 'stopping' | 'error';
  lastResponse: string;
  error?: string;
  maxThreads: number;
}
export interface ReviewEntry {
  ply: number;
  san: string;
  before: number;
  after: number;
  loss: number;
  quality: string;
  best: string;
}
