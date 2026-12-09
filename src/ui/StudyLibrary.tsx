import { useEffect, useState } from 'react';
import {
  emptyLibrary,
  libraryKey,
  readLibrary,
  type LibraryAction,
  type StudyEntry,
} from '../chess/library';

export function useStudyLibrary(fen?: string) {
  const [library, setLibrary] = useState(emptyLibrary);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!globalThis.chrome?.storage) return;
    let active = true;
    void chrome.storage.local
      .get(libraryKey)
      .then((value) => {
        if (active) setLibrary(readLibrary(value[libraryKey]));
      })
      .catch(() => {});
    const update = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes[libraryKey])
        setLibrary(readLibrary(changes[libraryKey].newValue));
    };
    chrome.storage.onChanged.addListener(update);
    return () => {
      active = false;
      chrome.storage.onChanged.removeListener(update);
    };
  }, []);
  const change = async (action: LibraryAction) => {
    try {
      const result = await chrome.runtime.sendMessage({
        type: 'aca-study-library',
        change: action,
      });
      if (!result?.ok) throw new Error();
      setError('');
    } catch {
      setError('The local study library could not be updated.');
    }
  };
  useEffect(() => {
    if (!fen || !library.history) return;
    const timer = setTimeout(() => void change({ action: 'visit', fen }), 800);
    return () => clearTimeout(timer);
  }, [fen, library.history]);
  return { library, change, error };
}

export function StudyLibrary({
  fen,
  opening,
  state,
  open,
}: {
  fen?: string;
  opening?: string;
  state: ReturnType<typeof useStudyLibrary>;
  open: (fen: string) => void;
}) {
  const { library, change, error } = state;
  const entries = (rows: StudyEntry[], from?: 'saved' | 'openings') =>
    rows.length ? (
      <ul>
        {rows.map((entry) => {
          const [, turn, , , , move] = entry.fen.split(' ');
          const title =
            entry.title || 'Move ' + move + ' · ' + (turn === 'w' ? 'White' : 'Black') + ' to play';
          return (
            <li key={entry.fen}>
              <button className="soft-button" onClick={() => open(entry.fen)}>
                {title}
              </button>
              {from && (
                <button
                  className="text-button"
                  onClick={() => void change({ action: 'remove', from, fen: entry.fen })}
                  aria-label={'Remove ' + title}
                >
                  Remove
                </button>
              )}
            </li>
          );
        })}
      </ul>
    ) : (
      <p>Nothing here yet.</p>
    );
  return (
    <details>
      <summary>Study library</summary>
      <label>
        <input
          type="checkbox"
          checked={library.history}
          onChange={(event) => void change({ action: 'history', enabled: event.target.checked })}
        />{' '}
        Keep recent positions on this device
      </label>
      {fen && (
        <div className="panel-actions">
          <button className="soft-button" onClick={() => void change({ action: 'save', fen })}>
            Save position
          </button>
          {opening && (
            <button
              className="soft-button"
              onClick={() => void change({ action: 'opening', fen, title: opening })}
            >
              Favorite opening
            </button>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <h3>Saved positions</h3>
      {entries(library.saved, 'saved')}
      <h3>Favorite openings</h3>
      {entries(library.openings, 'openings')}
      <h3>Recent study</h3>
      {entries(library.recent)}
    </details>
  );
}
