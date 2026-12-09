import { useEffect, useState } from 'react';

export function FirstUseGuide() {
  const key = 'aca-first-use-guide-dismissed';
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    if (!globalThis.chrome?.storage) return;
    void chrome.storage.local
      .get(key)
      .then((state) => setDismissed(state[key] === true))
      .catch(() => {});
  }, []);
  if (dismissed) return null;
  return (
    <section aria-label="Quick guide" className="study-result">
      <b>Start a study</b>
      <p>
        Open a chessboard on Chess.com or Lichess. Use Arrows to see moves and Lines to explore
        continuations. Open Settings to change the panel or save a position.
      </p>
      <button
        className="soft-button"
        onClick={() => {
          setDismissed(true);
          void chrome.storage.local.set({ [key]: true }).catch(() => {});
        }}
      >
        Got it
      </button>
    </section>
  );
}
