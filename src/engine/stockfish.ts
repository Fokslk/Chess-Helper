import {
  parseOption,
  type EngineCapabilities,
  type EngineId,
  type EngineProvider,
} from './provider';
import { engineCompatible, engines } from './catalog';
import { Latest } from './throttle';
import type { Analysis, EngineDiagnostics, EngineStatus, Settings } from '../types';
import { parseInfo } from './uci';
import { Chess } from 'chess.js';
export interface Engine extends EngineProvider {
  init(): Promise<void>;
  analyze(
    fen: string,
    settings: Settings,
    update?: (analysis: Analysis) => void,
    rootMove?: string,
    history?: { start: string; moves: string[] },
  ): Promise<Analysis>;
  stop(): void;
  dispose(): void;
}
export class StockfishEngine implements Engine {
  readonly identity: { id: EngineId; name: string; version: string };
  readonly capabilities: EngineCapabilities = {
    threads: { min: 1, max: 1, default: 1 },
    limitStrength: false,
    continuous: true,
    multiPv: false,
  };
  private readonly setup = new AbortController();
  private options = new Map<string, string>();
  private multiPvRange?: { max: number };
  private hashRange?: { min: number; max: number };
  private training = false;
  private streamMs: number;
  private diagnosticUpdates = new Latest<EngineDiagnostics>((value) => this.onDiagnostics(value));
  constructor(id: EngineId = 'lite', training = false, streamMs = 100) {
    this.identity = { id, name: engines[id].name, version: engines[id].version };
    this.capabilities.continuous = id !== 'sf11';
    this.training = training;
    this.streamMs = streamMs;
  }
  private worker?: Worker;
  private initialized?: Promise<void>;
  private waiter?: (line: string) => void;
  private busy = false;
  private serial: Promise<unknown> = Promise.resolve();
  private disposed = false;
  private stopTimer?: ReturnType<typeof setTimeout>;
  private cancellation = 0;
  private diagnostics: EngineDiagnostics = {
    initialized: false,
    search: 'idle',
    lastResponse: '',
    maxThreads: 1,
  };
  onDiagnostics: (value: EngineDiagnostics) => void = () => {};
  private report(value: Partial<EngineDiagnostics>) {
    Object.assign(this.diagnostics, value);
    if (Object.keys(value).length === 1 && 'lastResponse' in value)
      this.diagnosticUpdates.publish({ ...this.diagnostics });
    else {
      this.diagnosticUpdates.cancel();
      this.onDiagnostics({ ...this.diagnostics });
    }
  }
  private failSearch?: (reason: Error) => void;
  private initializationTimer?: ReturnType<typeof setTimeout>;
  private rejectInitialization?: (error: Error) => void;
  onStatus: (status: EngineStatus, message?: string) => void = () => {};
  init(): Promise<void> {
    if (this.initialized) return this.initialized;
    this.onStatus('loading');
    this.report({ search: 'initializing', error: undefined });
    this.initialized = this.workerUrl()
      .then(
        (url) =>
          new Promise<void>((resolve, reject) => {
            if (this.disposed) {
              reject(new DOMException('Engine disposed.', 'AbortError'));
              return;
            }
            this.worker = new Worker(url);
            this.rejectInitialization = reject;
            this.initializationTimer = setTimeout(() => {
              const error = new Error('Engine initialization timed out. Reload to retry.');
              reject(error);
              this.rejectInitialization = undefined;
              this.dispose();
              this.onStatus('error', error.message);
              this.report({ search: 'error', error: error.message });
            }, 20000);
            this.worker.onerror = (event) => {
              clearTimeout(this.initializationTimer);
              const error = new Error(
                `Local Stockfish failed to load: ${event.message || 'worker initialization error'}. Reload to retry.`,
              );
              this.failSearch?.(error);
              this.worker?.terminate();
              this.worker = undefined;
              this.disposed = true;
              this.onStatus('error', error.message);
              this.report({ initialized: false, search: 'error', error: error.message });
              this.rejectInitialization = undefined;
              reject(error);
            };
            this.worker.onmessage = (e) => {
              const line = String(e.data).trim();
              const option = parseOption(line);
              if (option?.name === 'UCI_Elo' && option.spin) this.capabilities.elo = option.spin;
              if (option?.name === 'Skill Level' && option.spin)
                this.capabilities.skill = option.spin;
              if (option?.name === 'MultiPV' && option.spin) {
                this.multiPvRange = option.spin;
                this.capabilities.multiPv = option.spin.max > 1;
              }
              if (option?.name === 'Hash' && option.spin) this.hashRange = option.spin;
              if (option?.name === 'UCI_LimitStrength') this.capabilities.limitStrength = true;
              if (option?.name === 'Threads' && option.spin) {
                this.capabilities.threads = { ...option.spin, max: 1 };
                this.report({ maxThreads: this.capabilities.threads.max });
              }
              this.report({ lastResponse: line.slice(0, 500) });
              if (line === 'uciok') this.send('isready');
              if (line === 'readyok') {
                clearTimeout(this.initializationTimer);
                this.rejectInitialization = undefined;
                this.onStatus('ready');
                this.report({ initialized: true, search: 'idle' });
                resolve();
              }
              this.waiter?.(line);
            };
            this.send('uci');
          }),
      )
      .catch((error) => {
        if (!this.disposed) {
          this.onStatus('error', error.message);
          this.report({ search: 'error', error: error.message });
        }
        throw error;
      });
    return this.initialized;
  }
  private async workerUrl(): Promise<URL> {
    const { id } = this.identity;
    if (!engineCompatible(id))
      throw new Error(
        'Multithreading requires an isolated extension workspace. Use Lite on this website.',
      );
    return new URL(`engine/${engines[id].worker}.js`, document.baseURI);
  }
  private option(name: string, value: string | number | boolean) {
    const text = String(value);
    if (this.options.get(name) === text) return;
    this.options.set(name, text);
    this.send('setoption name ' + name + ' value ' + text);
  }
  private send(command: string) {
    this.worker?.postMessage(command);
  }
  analyze(
    fen: string,
    settings: Settings,
    update?: (analysis: Analysis) => void,
    rootMove?: string,
    history?: { start: string; moves: string[] },
  ): Promise<Analysis> {
    const ticket = this.cancellation;
    const task = this.serial
      .catch(() => {})
      .then(async () => {
        await this.init();
        if (this.disposed || ticket !== this.cancellation)
          throw new DOMException('Search superseded before initialization.', 'AbortError');
        const board = new Chess(fen);
        if (board.isGameOver()) {
          const analysis: Analysis = {
            fen,
            variations: [
              {
                rank: 1,
                depth: 0,
                ...(board.isCheckmate()
                  ? {
                      mate: 0,
                      winner: board.turn() === 'w' ? ('black' as const) : ('white' as const),
                    }
                  : { cp: 0 }),
                moves: [],
                nodes: 0,
                nps: 0,
              },
            ],
          };
          update?.(analysis);
          return analysis;
        }
        const legalRootMoves = new Set(board.moves({ verbose: true }).map((move) => move.lan));
        if (rootMove !== undefined && !legalRootMoves.has(rootMove))
          throw new Error('Review requested an illegal candidate move.');
        const elo = this.capabilities.limitStrength ? this.capabilities.elo : undefined;
        const skill = this.capabilities.skill;
        const limited = this.training && !settings.maximumStrength && !!(elo || skill);
        this.onStatus('analyzing');
        this.report({ search: 'searching', error: undefined });
        this.busy = true;
        return new Promise<Analysis>((resolve, reject) => {
          const analysis: Analysis = { fen, variations: [] };
          const stream = new Latest<Analysis>((value) => update?.(value), this.streamMs);
          const finish = () => {
            stream.flush();
            clearTimeout(this.stopTimer);
            this.busy = false;
            this.waiter = undefined;
            this.failSearch = undefined;
            this.onStatus('ready');
            this.report({ search: 'idle' });
            resolve(structuredClone(analysis));
          };
          this.failSearch = (error) => {
            stream.cancel();
            clearTimeout(this.stopTimer);
            this.busy = false;
            this.waiter = undefined;
            reject(error);
          };
          this.waiter = (line) => {
            const v = parseInfo(line, fen);
            if (v && !limited && legalRootMoves.has(v.moves[0])) {
              analysis.variations[v.rank - 1] = v;
              stream.publish(structuredClone(analysis));
            }
            if (line.startsWith('bestmove ')) {
              const move = line.split(/\s+/)[1];
              if (!legalRootMoves.has(move)) {
                const error = new Error(`${this.identity.name} returned an illegal move.`);
                this.failSearch?.(error);
                this.onStatus('error', error.message);
                this.report({ search: 'error', error: error.message });
                return;
              }
              analysis.bestMove = move;
              finish();
            }
          };
          if (this.capabilities.threads.max > 1)
            this.option('Threads', Math.min(settings.threads, this.capabilities.threads.max));
          if (this.hashRange && this.hashRange.max > this.hashRange.min)
            this.option(
              'Hash',
              Math.max(this.hashRange.min, Math.min(this.hashRange.max, settings.hashMb)),
            );
          if (this.multiPvRange)
            this.option('MultiPV', limited ? 1 : Math.min(this.multiPvRange.max, settings.multiPv));
          if (this.capabilities.limitStrength) this.option('UCI_LimitStrength', limited && !!elo);
          if (skill)
            this.option(
              'Skill Level',
              !limited || elo
                ? skill.max
                : Math.max(skill.min, Math.min(skill.max, settings.trainingElo)),
            );
          if (limited && elo)
            this.option('UCI_Elo', Math.max(elo.min, Math.min(elo.max, settings.trainingElo)));
          this.send(
            history && history.moves.length
              ? 'position fen ' + history.start + ' moves ' + history.moves.join(' ')
              : 'position fen ' + fen,
          );
          const depth = settings.depth > 0 ? ` depth ${settings.depth}` : '';
          const command = this.capabilities.continuous
            ? depth
              ? 'go' + depth
              : 'go infinite'
            : `go${depth} movetime 900`;
          this.send(rootMove ? command + ' searchmoves ' + rootMove : command);
        });
      });
    this.serial = task;
    return task;
  }
  stop() {
    this.cancellation++;
    if (this.busy) {
      this.send('stop');
      clearTimeout(this.stopTimer);
      this.report({ search: 'stopping' });
      this.stopTimer = setTimeout(() => {
        const error = new Error('Stockfish did not acknowledge stop. Retry the engine.');
        this.failSearch?.(error);
        this.dispose();
        this.onStatus('error', error.message);
        this.report({ search: 'error', error: error.message });
      }, 4000);
    }
  }
  dispose() {
    this.disposed = true;
    this.setup.abort();
    clearTimeout(this.initializationTimer);
    clearTimeout(this.stopTimer);
    this.diagnosticUpdates.cancel();
    this.rejectInitialization?.(new DOMException('Engine initialization cancelled.', 'AbortError'));
    this.rejectInitialization = undefined;
    this.failSearch?.(new DOMException('Analysis cancelled.', 'AbortError'));
    this.worker?.terminate();
    this.worker = undefined;
    this.waiter = undefined;
    this.onStatus('off');
    this.report({ initialized: false, search: 'idle' });
  }
}
