import { positionError } from './recognition';

export const libraryKey = 'aca-study-library';
export type StudyEntry = { fen: string; title?: string };
export type StudyLibrary = {
  history: boolean;
  recent: StudyEntry[];
  saved: StudyEntry[];
  openings: StudyEntry[];
};

export const emptyLibrary: StudyLibrary = { history: false, recent: [], saved: [], openings: [] };

export function readLibrary(value: unknown): StudyLibrary {
  if (!value || typeof value !== 'object') return emptyLibrary;
  const data = value as Partial<StudyLibrary>;
  const entries = (items: unknown): StudyEntry[] =>
    Array.isArray(items)
      ? items
          .slice(0, 40)
          .flatMap((item) =>
            typeof item?.fen === 'string' && item.fen.length <= 150
              ? [
                  {
                    fen: item.fen,
                    title: typeof item.title === 'string' ? item.title.slice(0, 80) : undefined,
                  },
                ]
              : [],
          )
      : [];
  return {
    history: data.history === true,
    recent: entries(data.recent),
    saved: entries(data.saved),
    openings: entries(data.openings),
  };
}

export type LibraryAction =
  | { action: 'history'; enabled: boolean }
  | { action: 'visit' | 'save' | 'opening'; fen: string; title?: string }
  | { action: 'remove'; from: 'saved' | 'openings'; fen: string };

export function updateLibrary(current: StudyLibrary, change: LibraryAction): StudyLibrary {
  if (change.action === 'history') {
    return {
      ...current,
      history: change.enabled === true,
      recent: change.enabled === true ? current.recent : [],
    };
  }
  if (change.action === 'remove') {
    if (change.from !== 'saved' && change.from !== 'openings') return current;
    return {
      ...current,
      [change.from]: current[change.from].filter((entry) => entry.fen !== change.fen),
    };
  }
  if (
    !['visit', 'save', 'opening'].includes(change.action) ||
    typeof change.fen !== 'string' ||
    change.fen.length > 150 ||
    positionError(change.fen)
  )
    return current;
  if (change.action === 'visit' && !current.history) return current;
  const list =
    change.action === 'save' ? 'saved' : change.action === 'opening' ? 'openings' : 'recent';
  const title = typeof change.title === 'string' ? change.title.trim().slice(0, 80) : undefined;
  return {
    ...current,
    [list]: [
      { fen: change.fen, title },
      ...current[list].filter((entry) => entry.fen !== change.fen),
    ].slice(0, 40),
  };
}
