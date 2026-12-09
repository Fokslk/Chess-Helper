import {
  archiveHint,
  completedCheckpoint,
  extendCheckpoint,
  selectedFinalHistory,
  visibleOutcome,
  websiteGame,
} from './acquisition';
import { gameRequest } from './client';
import type { Checkpoint } from './library';
import { siteKey, type Result } from './record';
import type { NativePosition } from '../chess/recognition';
import type { PageContext } from '../types';

export interface ReviewAvailability {
  id?: string;
  message?: string;
}
function addressOf(url: URL) {
  return (
    url.origin +
    url.pathname +
    (url.pathname === '/practice/custom' ? '?fen=' + (url.searchParams.get('fen') || '') : '')
  );
}
export class ReviewObservation {
  state: ReviewAvailability = {};
  private recordMoves = false;
  get recording() {
    return this.recordMoves;
  }
  set recording(enabled: boolean) {
    this.recordMoves = enabled;
    if (!enabled) this.checkpoint = undefined;
  }
  private address = '';
  private signature = '';
  private nextCheck = 0;
  private controller = new AbortController();
  private checkpoint?: Checkpoint;
  private attemptedArchive = false;
  private busy = false;
  dispose() {
    this.controller.abort();
  }
  current(url: URL) {
    return this.address === addressOf(url) ? this.state : undefined;
  }
  inspect(ctx: PageContext, native: NativePosition | undefined, board: HTMLElement | null) {
    if (ctx.diagnostics?.availability === 'integration-disabled') return;
    const url = new URL(location.href);
    const address = addressOf(url);
    if (this.address !== address) {
      this.dispose();
      this.controller = new AbortController();
      this.address = address;
      this.state = {};
      this.signature = '';
      this.checkpoint = undefined;
      this.attemptedArchive = false;
      this.busy = false;
      this.nextCheck = 0;
    }
    if (this.busy || Date.now() < this.nextCheck) return;
    this.nextCheck = Date.now() + 650;
    const site = websiteGame(url);
    if (!site) return;
    const source = board && native?.board === board && native.url === url.href ? native : undefined;
    if (source?.variant && !['standard', 'fromPosition', 'chess'].includes(source.variant)) return;
    // Computer opponents can start another game on the same URL.
    if (
      site.bot &&
      this.state.id &&
      !ctx.diagnostics?.terminalResult &&
      !ctx.diagnostics?.completedPgn
    ) {
      this.state = {};
      this.signature = '';
    }
    if (this.state.id) return;
    const result = visibleOutcome(document);
    const finished = !!result || !!ctx.diagnostics?.completedPgn;
    const archiveRoute = /\/analysis(?:\/|$)|^\/games\/view\//.test(url.pathname);
    if (!finished && !archiveRoute && !this.recording) return;
    const sig = [ctx.fen, ctx.pgn, source?.pgn, result, this.recording, archiveRoute].join('|');
    if (sig === this.signature) return;
    this.signature = sig;
    const signal = this.controller.signal;
    this.busy = true;
    const run = async () => {
      const save = async (pgn: string, expectedPlies?: number, expected?: Result) => {
        const linked = /^\[(?:Link|Site)\s+"(https?:\/\/[^"]+)"\]/im.exec(pgn)?.[1];
        const claimed = linked ? websiteGame(new URL(linked)) : undefined;
        if (
          claimed?.siteId &&
          site.siteId &&
          (claimed.source !== site.source || claimed.siteId !== site.siteId)
        )
          throw new Error('Different source game.');
        signal.throwIfAborted();
        const record = await gameRequest<{ id: string }>('add', {
          pgn,
          result: expected,
          expectedPlies,
          expectedId: site.siteId,
        });
        signal.throwIfAborted();
        this.state = { id: record.id };
      };
      if (finished || archiveRoute) {
        const raw = [
          ...document.querySelectorAll<HTMLTextAreaElement>(
            'textarea.pgn,.pgn textarea,[data-pgn]',
          ),
        ]
          .filter((el) => !el.closest('.mini-game,.mini-board'))
          .map((el) => el.getAttribute('data-pgn') || el.value || el.textContent);
        for (const pgn of new Set(source?.pgn || raw.length ? [source?.pgn, ...raw] : [ctx.pgn])) {
          if (!pgn) continue;
          const expected =
            source?.pgn === pgn && Array.isArray(source.sans) && source.sans.length
              ? source.sans.length
              : undefined;
          try {
            await save(pgn, expected, result);
            return;
          } catch {
            signal.throwIfAborted();
          }
        }
      }
      const key = siteKey(site.source, site.siteId);
      // A full, anchored native history can also supply the final record without prior recording.
      if (ctx.fen && (this.recording || finished) && ctx.diagnostics?.positionValid) {
        if (this.recording && key && !this.checkpoint) {
          const stored = await gameRequest<Checkpoint | undefined>('checkpoint');
          signal.throwIfAborted();
          this.checkpoint = stored;
        }
        signal.throwIfAborted();
        const root =
          source?.initialFen || (site.bot ? url.searchParams.get('fen') : undefined) || undefined;
        const next = extendCheckpoint(
          key || 'current',
          ctx.fen,
          { initialFen: root, sans: source?.sans, fens: source?.fens },
          this.checkpoint,
        );
        if (next) {
          if (this.recording && key && next !== this.checkpoint) {
            await gameRequest('record', { checkpoint: next });
            signal.throwIfAborted();
            this.checkpoint = next;
          }
          if (result) {
            const complete = completedCheckpoint(
              next,
              ctx.fen,
              result,
              selectedFinalHistory(document, next),
            );
            if (complete) {
              await save(complete, next.sans.length, result);
              return;
            }
          }
        }
      }
      if (finished || archiveRoute) {
        if (!this.attemptedArchive && site.siteId) {
          this.attemptedArchive = true;
          try {
            const record = await gameRequest<{ id: string }>('fetch-public', {
              hint: archiveHint(document, source?.pgn || ctx.pgn),
              result,
              expectedId: site.siteId,
            });
            signal.throwIfAborted();
            this.state = { id: record.id };
            return;
          } catch {
            signal.throwIfAborted();
          }
        }
        this.state = {
          message:
            'The complete game record is unavailable here. Import a completed PGN in Game Review.',
        };
      }
    };
    void run()
      .catch(() => {
        if (!signal.aborted)
          this.state = {
            message: 'Could not read the complete game record. You can import a PGN.',
          };
      })
      .finally(() => {
        if (!signal.aborted) this.busy = false;
      });
  }
}
