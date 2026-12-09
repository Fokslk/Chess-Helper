import type { GameRecord } from './record';
import { siteKey } from './record';
import type { Report } from './method';

export interface LibraryOptions {
  limit: number;
  recording: boolean;
}
interface StoredGame extends GameRecord {
  identity?: string;
  reviewed?: number;
}
export type GameListing = Omit<StoredGame, 'pgn'>;
export interface Checkpoint {
  key: string;
  root: string;
  sans: string[];
  fen: string;
  time: number;
}
const defaults: LibraryOptions = { limit: 30, recording: false };
let database: Promise<IDBDatabase> | undefined;
function db() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('aca-game-review', 1);
    req.onupgradeneeded = () => {
      const games = req.result.createObjectStore('games', { keyPath: 'id' });
      games.createIndex('fingerprint', 'fingerprint');
      games.createIndex('identity', 'identity', { unique: true });
      const reports = req.result.createObjectStore('reports', { keyPath: 'key' });
      reports.createIndex('game', 'gameId');
      req.result.createObjectStore('checkpoints', { keyPath: 'key' });
      req.result.createObjectStore('config');
    };
    req.onerror = () => {
      database = undefined;
      reject(req.error);
    };
    req.onsuccess = () => {
      const handle = req.result;
      handle.onversionchange = () => {
        handle.close();
        database = undefined;
      };
      resolve(handle);
    };
  });
  return database;
}
function get<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function transaction<T>(
  stores: string[],
  mode: IDBTransactionMode,
  action: (tx: IDBTransaction) => Promise<T>,
) {
  const tx = (await db()).transaction(stores, mode);
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('Local storage update was interrupted.'));
  });
  try {
    const value = await action(tx);
    await done;
    return value;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      /* Finished transaction. */
    }
    await done.catch(() => {});
    throw error;
  }
}
async function erase(tx: IDBTransaction, id: string) {
  const reports = tx.objectStore('reports');
  const keys = await get(reports.index('game').getAllKeys(id));
  for (const key of keys) reports.delete(key);
  tx.objectStore('games').delete(id);
}
async function trim(tx: IDBTransaction, limit: number) {
  const all: StoredGame[] = await get(tx.objectStore('games').getAll());
  all.sort((a, b) => b.savedAt - a.savedAt);
  for (const game of all.slice(limit)) await erase(tx, game.id);
}
const stores = ['games', 'reports', 'config'];
export const reviewLibrary = {
  async list() {
    return transaction(['games', 'config'], 'readonly', async (tx) => {
      const games: StoredGame[] = await get(tx.objectStore('games').getAll());
      const options: LibraryOptions =
        (await get(tx.objectStore('config').get('options'))) || defaults;
      return {
        games: games.sort((a, b) => b.savedAt - a.savedAt).map(({ pgn, ...summary }) => summary),
        options,
      };
    });
  },
  async options(value: Partial<LibraryOptions>) {
    return transaction([...stores, 'checkpoints'], 'readwrite', async (tx) => {
      const config = tx.objectStore('config');
      const old: LibraryOptions = (await get(config.get('options'))) || defaults;
      const next = {
        limit: [10, 30, 60, 100].includes(value.limit!) ? value.limit! : old.limit,
        recording: typeof value.recording === 'boolean' ? value.recording : old.recording,
      };
      config.put(next, 'options');
      if (!next.recording) tx.objectStore('checkpoints').clear();
      await trim(tx, next.limit);
      return next;
    });
  },
  async add(record: GameRecord) {
    return transaction(stores, 'readwrite', async (tx) => {
      const games = tx.objectStore('games'),
        identity = siteKey(record.source, record.siteId);
      let existing: StoredGame | undefined = identity
        ? await get(games.index('identity').get(identity))
        : undefined;
      if (existing && existing.fingerprint !== record.fingerprint)
        throw new Error('Another move record already exists for this game identifier.');
      if (!existing) {
        const same: StoredGame[] = await get(games.index('fingerprint').getAll(record.fingerprint));
        const compatible = same.filter((game) =>
          (['white', 'black', 'date'] as const).every(
            (k) => !record[k] || !game[k] || record[k]?.toLowerCase() === game[k]?.toLowerCase(),
          ),
        );
        existing =
          compatible.find((game) => game.id === record.id) ||
          (compatible.length === 1 &&
          (identity ? !compatible[0].identity : !!compatible[0].identity)
            ? compatible[0]
            : undefined);
      }
      if (
        existing &&
        (!identity || existing.identity) &&
        (!record.white || existing.white) &&
        (!record.black || existing.black) &&
        (!record.opening || existing.opening) &&
        (!record.date || existing.date)
      )
        return existing;
      const entry: StoredGame = {
        ...record,
        source: identity ? record.source : existing?.source || record.source,
        siteId: record.siteId || existing?.siteId,
        id: existing?.id || record.id,
        identity: identity || existing?.identity,
        reviewed: existing?.reviewed,
        white: record.white || existing?.white,
        black: record.black || existing?.black,
        date: record.date || existing?.date,
        opening: record.opening || existing?.opening,
      };
      games.put(entry);
      await trim(tx, ((await get(tx.objectStore('config').get('options'))) || defaults).limit);
      return entry;
    });
  },
  async game(id: string): Promise<GameRecord | undefined> {
    return transaction(['games'], 'readonly', (tx) => get(tx.objectStore('games').get(id)));
  },
  async reports(id: string): Promise<Report[]> {
    return transaction(['reports'], 'readonly', (tx) =>
      get(tx.objectStore('reports').index('game').getAll(id)),
    );
  },
  async save(report: Report) {
    return transaction(['games', 'reports'], 'readwrite', async (tx) => {
      const games = tx.objectStore('games'),
        reports = tx.objectStore('reports');
      const game: StoredGame | undefined = await get(games.get(report.gameId));
      if (
        !game ||
        game.fingerprint !== report.fingerprint ||
        !Array.isArray(report.rows) ||
        game.plies !== report.rows.length ||
        !report.rows.every((r, i) => r.ply === i + 1)
      )
        throw new Error('Only a complete review of this saved game can be stored.');
      reports.put(report);
      games.put({ ...game, opening: report.opening || game.opening, reviewed: report.finishedAt });
    });
  },
  async remove(id: string) {
    return transaction(['games', 'reports'], 'readwrite', (tx) => erase(tx, id));
  },
  async clear() {
    return transaction(['games', 'reports', 'checkpoints'], 'readwrite', async (tx) => {
      for (const s of tx.objectStoreNames) tx.objectStore(s).clear();
    });
  },
  async checkpoint(key: string): Promise<Checkpoint | undefined> {
    return transaction(['checkpoints'], 'readonly', (tx) =>
      get(tx.objectStore('checkpoints').get(key)),
    );
  },
  async record(next: Checkpoint) {
    return transaction(['config', 'checkpoints'], 'readwrite', async (tx) => {
      if (!(await get(tx.objectStore('config').get('options')))?.recording) return;
      const store = tx.objectStore('checkpoints');
      const prev: Checkpoint | undefined = await get(store.get(next.key));
      if (
        prev &&
        (prev.root !== next.root ||
          prev.sans.length > next.sans.length ||
          prev.sans.some((san, i) => san !== next.sans[i]))
      )
        return;
      store.put(next);
      const all: Checkpoint[] = await get(store.getAll());
      for (const item of all
        .sort((a, b) => b.time - a.time)
        .filter((p, i) => i >= 12 || Date.now() - p.time > 30 * 86400000))
        store.delete(item.key);
    });
  },
};
