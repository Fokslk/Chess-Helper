import { Chess } from 'chess.js';
import { StockfishEngine } from '../engine/stockfish';
import { engines, type EngineId } from '../engine/catalog';
import type { Settings } from '../types';
import { trainingCandidates } from './style';
import { playstylePick } from './playstyles';
export type PracticePlayer = 'human' | Settings['engineId'];
export interface PracticeConfig {
  white: PracticePlayer;
  black: PracticePlayer;
  whiteElo: number;
  blackElo: number;
  whiteMaximum: boolean;
  providerStrength?: Partial<
    Record<EngineId, Partial<Record<'white' | 'black', { value: number; maximum: boolean }>>>
  >;
  blackMaximum: boolean;
  depth: number;
  delayMs: number;
  style: number;
}
export interface PracticeState {
  state: 'idle' | 'running' | 'paused' | 'finished' | 'error';
  fen: string;
  pgn: string;
  gameId?: string;
  positions: string[];
  moves: string[];
  message: string;
  lastEngineMove?: { provider: EngineId; san: string; limited: boolean };
}
/** Owns only a chess.js game. It has no website adapter, DOM or input-automation access. */
export class PracticeController {
  private game = new Chess();
  private gameId?: string;
  private rootFen = this.game.fen();
  private positions = [this.game.fen()];
  private workers = new Map<string, StockfishEngine>();
  private epoch = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private state: PracticeState['state'] = 'idle';
  private config?: PracticeConfig;
  private settings?: Settings;
  private lastEngineMove?: PracticeState['lastEngineMove'];
  onChange: (state: PracticeState) => void = () => {};
  private emit(message = '') {
    this.onChange({
      state: this.state,
      fen: this.game.fen(),
      pgn: this.game.pgn(),
      gameId: this.gameId,
      positions: [...this.positions],
      moves: this.game.history(),
      message,
      lastEngineMove: this.lastEngineMove,
    });
  }
  start(fen: string, settings: Settings, config: PracticeConfig) {
    this.stop(false);
    this.game = new Chess(fen);
    this.gameId = crypto.randomUUID();
    this.game.setHeader(
      'White',
      config.white === 'human' ? 'Local White' : engines[config.white].name,
    );
    this.game.setHeader(
      'Black',
      config.black === 'human' ? 'Local Black' : engines[config.black].name,
    );
    this.game.setHeader('Date', new Date().toISOString().slice(0, 10).replaceAll('-', '.'));
    this.lastEngineMove = undefined;
    this.rootFen = fen;
    this.positions = [fen];
    this.settings = { ...settings };
    this.config = {
      ...config,
      depth: Math.max(1, Math.min(20, Math.round(config.depth))),
      delayMs: Math.max(0, Math.min(3000, config.delayMs)),
    };
    this.state = 'running';
    this.emit();
    void this.advance();
  }
  pause() {
    this.epoch++;
    clearTimeout(this.timer);
    for (const w of this.workers.values()) w.stop();
    if (this.state === 'running') this.state = 'paused';
    this.emit('Practice paused.');
  }
  resume() {
    if (this.state !== 'paused') return;
    this.state = 'running';
    this.emit();
    void this.advance();
  }
  stop(emit = true) {
    this.epoch++;
    clearTimeout(this.timer);
    for (const w of this.workers.values()) w.dispose();
    this.workers.clear();
    this.state = 'idle';
    if (emit) this.emit('Practice stopped.');
  }
  step() {
    if (!this.config || !this.settings || !['paused', 'running'].includes(this.state)) return;
    this.pause();
    void this.advance(true);
  }
  humanMove(from: string, to: string, promotion = 'q') {
    if (this.state !== 'running' || this.player() !== 'human') return;
    try {
      this.game.move({ from, to, promotion });
      this.committed();
    } catch {
      this.emit('Illegal move.');
    }
  }
  private player() {
    return this.game.turn() === 'w' ? this.config?.white : this.config?.black;
  }
  private terminal() {
    if (!this.game.isGameOver()) return false;
    this.state = 'finished';
    this.epoch++;
    const result = this.game.isCheckmate() ? (this.game.turn() === 'w' ? '0-1' : '1-0') : '1/2-1/2';
    this.game.setHeader('Result', result);
    this.emit(
      this.game.isCheckmate() ? 'Checkmate.' : this.game.isStalemate() ? 'Stalemate.' : 'Draw.',
    );
    for (const w of this.workers.values()) w.dispose();
    this.workers.clear();
    return true;
  }
  private committed(single = false) {
    this.positions.push(this.game.fen());
    if (this.terminal()) return;
    if (single) this.state = 'paused';
    this.emit();
    if (this.state === 'running')
      this.timer = setTimeout(() => void this.advance(), this.config!.delayMs);
  }
  private async advance(single = false) {
    if ((!single && this.state !== 'running') || !this.config || !this.settings || this.terminal())
      return;
    const player = this.player();
    if (player === 'human' && !single) {
      this.emit('Your move.');
      return;
    }
    const id = player === 'human' ? 'lite' : player!;
    const key = `${this.game.turn()}:${id}`;
    let worker = this.workers.get(key);
    if (!worker) {
      worker = new StockfishEngine(id, true);
      this.workers.set(key, worker);
    }
    const ticket = ++this.epoch,
      fen = this.game.fen();
    try {
      const maximum =
        this.game.turn() === 'w' ? this.config.whiteMaximum : this.config.blackMaximum;
      const result = await worker.analyze(fen, {
        ...this.settings,
        depth: this.config.depth,
        multiPv: this.config.style || this.settings.playstyle !== 'Balanced' ? 5 : 1,
        maximumStrength: maximum,
        trainingElo: this.game.turn() === 'w' ? this.config.whiteElo : this.config.blackElo,
      });
      if (ticket !== this.epoch || this.game.fen() !== fen) return;
      let move = result.bestMove;
      if ((this.config.style || this.settings.playstyle !== 'Balanced') && maximum) {
        move =
          (this.settings.playstyle !== 'Balanced'
            ? playstylePick(result, this.settings.playstyle)?.move
            : trainingCandidates(result, [], this.config.style)[0]?.move) || move;
      }
      if (!move || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move))
        throw new Error('Engine returned no legal practice move.');
      const selected = this.game.move({
        from: move.slice(0, 2),
        to: move.slice(2, 4),
        promotion: move[4],
      });
      const capabilities = worker.capabilities;
      this.lastEngineMove = {
        provider: id,
        san: selected.san,
        limited:
          !maximum && !!(capabilities.skill || (capabilities.limitStrength && capabilities.elo)),
      };
      this.committed(single);
    } catch (error) {
      if (ticket === this.epoch) {
        this.stop(false);
        this.state = 'error';
        this.emit(String((error as Error).message));
      }
    }
  }
  get initialFen() {
    return this.rootFen;
  }
  get humanTurn() {
    return this.state === 'running' && this.player() === 'human';
  }
  dispose() {
    this.stop(false);
  }
}
