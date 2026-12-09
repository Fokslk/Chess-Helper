import { loadMaiaModel } from '../engine/assets';
import { legalPolicy, maiaTokens } from './maia-encoding';
import type { HumanMove } from './style';
import { maia3 } from '../engine/catalog';
import type { PredictionProvider } from '../engine/provider';
export class MaiaProvider implements PredictionProvider {
  readonly identity = maia3;
  readonly ratingRange = maia3.ratingRange;
  private worker?: Worker;
  private ready?: Promise<void>;
  private next = 0;
  private disposed = false;
  private epoch = 0;
  private pending = new Map<
    number,
    {
      resolve: (data: any) => void;
      reject: (e: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  private request(data: object, transfer: Transferable[] = []): Promise<any> {
    if (this.disposed)
      return Promise.reject(new DOMException('Human inference disposed.', 'AbortError'));
    const id = ++this.next;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Local Maia3 worker did not respond. Retry Human mode.'));
        this.dispose();
      }, 30000);
      this.pending.set(id, { resolve, reject, timer });
      this.worker!.postMessage({ id, ...data }, transfer);
    });
  }
  init(): Promise<void> {
    return (this.ready ||= (async () => {
      const asset = { model: await loadMaiaModel() };
      if (this.disposed) throw new DOMException('Human inference disposed.', 'AbortError');
      this.worker = new Worker(new URL('./maia.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => {
        const p = this.pending.get(e.data.id);
        if (!p) return;
        clearTimeout(p.timer);
        this.pending.delete(e.data.id);
        if (e.data.error) p.reject(new Error(e.data.error));
        else p.resolve(e.data);
      };
      this.worker.onerror = (e) => {
        for (const p of this.pending.values()) {
          clearTimeout(p.timer);
          p.reject(new Error(e.message || 'Neural worker failed.'));
        }
        this.pending.clear();
        this.dispose();
      };
      const buffers = [asset.model];
      await this.request({ ...asset, base: new URL('ort/', document.baseURI).href }, buffers);
    })());
  }
  async predict(
    fen: string,
    rating: number,
    history = [fen],
  ): Promise<{ moves: HumanMove[]; ms: number }> {
    const ticket = this.epoch;
    await this.init();
    if (ticket !== this.epoch) throw new DOMException('Human inference superseded.', 'AbortError');
    const tokens = maiaTokens(history.at(-1) === fen ? history : [fen]);
    const response = await this.request({
      tokens,
      rating: Math.max(this.ratingRange.min, Math.min(this.ratingRange.max, rating)),
    });
    if (ticket !== this.epoch) throw new DOMException('Human inference superseded.', 'AbortError');
    return { moves: legalPolicy(fen, response.logits), ms: response.ms };
  }
  stop() {
    this.epoch++;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.worker?.terminate();
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new DOMException('Human inference cancelled.', 'AbortError'));
    }
    this.pending.clear();
  }
}
