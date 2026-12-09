import { isEngineId } from '../engine/catalog';
import type { ReviewEntry, Settings } from '../types';
import { profiles } from '../engine/performance';
import { sanitizeShortcuts } from './shortcuts';
export const defaults: Settings = {
  settingsRevision: 2,
  theme: 'dark',
  perspective: 'white',
  overlayMode: 'arrows',
  threats: false,
  openings: false,
  playstyle: 'Balanced',
  engineId: 'lite',
  trainingElo: 1600,
  maximumStrength: true,
  style: 0,
  analysisMode: 'engine',
  humanRating: 1500,
  humanModelId: 'maia3',
  humanComparison: false,
  performanceProfile: 'balanced',
  shortcuts: {},
  enabled: true,
  depth: 0,
  reviewDepth: 12,
  diagnostics: false,
  threads: 1,
  hashMb: 32,
  multiPv: 6,
  arrows: true,
  arrowColor: '#6dd49a',
  secondaryColor: '#80aaff',
  opacity: 0.8,
  thickness: 14,
  labels: false,
  evaluationBar: true,
  highlights: false,
  showPv: true,
  quality: true,
  density: 'comfortable',
  lichess: true,
  chesscom: true,
  panelWidth: 312,
};
export function sanitize(value: unknown): Settings {
  const s = { ...defaults };
  const v = value as Record<string, unknown>;
  if (!v || typeof v !== 'object') return s;
  const previousRevision = typeof v.settingsRevision === 'number' ? v.settingsRevision : 0;
  for (const key of Object.keys(s) as (keyof Settings)[]) {
    if (typeof v[key] === typeof s[key]) (s as unknown as Record<string, unknown>)[key] = v[key];
  }
  for (const [key, min, max] of [
    ['depth', 0, 60],
    ['reviewDepth', 4, 30],
    ['threads', 1, 8],
    ['trainingElo', 0, 4000],
    ['style', -100, 100],
    ['humanRating', 0, 5000],
    ['hashMb', 16, 256],
    ['multiPv', 1, 6],
    ['opacity', 0.1, 1],
    ['thickness', 4, 28],
    ['panelWidth', 260, 420],
  ] as const) {
    s[key] = Number.isFinite(s[key]) ? Math.max(min, Math.min(max, s[key])) : defaults[key];
    if (key !== 'opacity') s[key] = Math.round(s[key]);
  }
  // One-time bump: builds before 0.3.4 exposed three lines by default. A user who
  // deliberately saved three lines after loading 0.3.4 keeps that choice.
  if (previousRevision < 2 && s.multiPv === 3) s.multiPv = defaults.multiPv;
  s.settingsRevision = 2;
  if (!['dark', 'green', 'light', 'system'].includes(s.theme)) s.theme = defaults.theme;
  if (!['white', 'player'].includes(s.perspective)) s.perspective = 'white';
  if (!['arrows', 'piece', 'destination', 'hidden'].includes(s.overlayMode))
    s.overlayMode = 'arrows';
  if (!isEngineId(s.engineId)) s.engineId = 'lite';
  s.humanModelId = 'maia3';
  if (!['engine', 'human', 'style'].includes(s.analysisMode)) s.analysisMode = 'engine';
  if (!['comfortable', 'compact', 'expanded'].includes(s.density)) s.density = defaults.density;
  if (!Object.hasOwn(profiles, s.performanceProfile))
    s.performanceProfile = defaults.performanceProfile;
  s.shortcuts = sanitizeShortcuts(v.shortcuts);
  for (const key of ['arrowColor', 'secondaryColor'] as const)
    if (!/^#[0-9a-f]{6}$/i.test(s[key])) s[key] = defaults[key];
  if (typeof v.timeMs === 'number' && !('reviewDepth' in v)) s.depth = 0;
  return s;
}
export async function loadSettings(): Promise<Settings> {
  if (globalThis.chrome?.storage)
    return sanitize((await chrome.storage.local.get('preferences')).preferences);
  try {
    return sanitize(JSON.parse(localStorage.getItem('chess-helper-preferences') || '{}'));
  } catch {
    return { ...defaults };
  }
}
export async function saveSettings(settings: Settings) {
  if (globalThis.chrome?.storage)
    await chrome.storage.local.set({ preferences: sanitize(settings) });
  else localStorage.setItem('chess-helper-preferences', JSON.stringify(sanitize(settings)));
}
export async function saveGame(pgn: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('games', 'readwrite');
    tx.objectStore('games').put({ id: 'latest', pgn, savedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
export async function restoreGame(): Promise<string | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('games');
    const request = tx.objectStore('games').get('latest');
    request.onsuccess = () => {
      resolve(request.result?.pgn);
      db.close();
    };
    request.onerror = () => {
      reject(request.error);
      db.close();
    };
  });
}
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('chess-helper', 2);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains('games'))
        r.result.createObjectStore('games', { keyPath: 'id' });
      if (!r.result.objectStoreNames.contains('reviews'))
        r.result.createObjectStore('reviews', { keyPath: 'id' });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export async function clearGames() {
  const response = await chrome.runtime.sendMessage({ type: 'aca-game-library', op: 'clear' });
  if (!response?.ok) throw new Error('The game library could not be cleared.');
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['games', 'reviews'], 'readwrite');
    tx.objectStore('games').clear();
    tx.objectStore('reviews').clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
export interface SavedReview {
  pgn: string;
  rows: ReviewEntry[];
  savedAt: number;
}
export async function saveReview(pgn: string, rows: ReviewEntry[]): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('reviews', 'readwrite');
    tx.objectStore('reviews').put({ id: 'latest', pgn, rows, savedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
export async function restoreReview(): Promise<SavedReview | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const r = db.transaction('reviews').objectStore('reviews').get('latest');
    r.onsuccess = () => {
      resolve(r.result);
      db.close();
    };
    r.onerror = () => {
      reject(r.error);
      db.close();
    };
  });
}
