import { useEffect, useState } from 'react';
import { openingAt, type Opening } from '../analysis/openings';
import { sanLine } from '../chess/game';
import type { Settings } from '../types';

export function useStudyExtras(fen: string | undefined, settings: Settings) {
  const [opening, setOpening] = useState<{ fen: string; result?: Opening; error?: boolean }>();
  useEffect(() => {
    if (!fen || !settings.openings) return;
    let active = true;
    openingAt(fen).then(
      (result) => {
        if (active) setOpening({ fen, result });
      },
      () => {
        if (active) setOpening({ fen, error: true });
      },
    );
    return () => {
      active = false;
    };
  }, [fen, settings.openings]);
  return {
    opening: settings.openings && opening?.fen === fen ? opening : undefined,
  };
}

export function StudyExtras({
  fen,
  settings,
  study,
}: {
  fen?: string;
  settings: Settings;
  study: ReturnType<typeof useStudyExtras>;
}) {
  const [expanded, setExpanded] = useState(false);
  const opening = study.opening?.result;
  return (
    <>
      {settings.openings && (
        <section className="study-result openings" aria-label="Opening Explorer">
          <b>Opening Explorer</b>
          {opening?.n && (
            <p>
              {opening.n[0]} · {opening.n[1]}
            </p>
          )}
          {fen && opening?.m.length ? (
            <>
              <ul>
                {opening.m.slice(0, expanded ? undefined : 3).map(([uci, eco, name]) => (
                  <li key={uci}>
                    <strong>{sanLine(fen, [uci])[0] || uci}</strong>{' '}
                    <span>
                      {eco} · {name}
                    </span>
                  </li>
                ))}
              </ul>
              {opening.m.length > 3 && (
                <button className="soft-button" onClick={() => setExpanded(!expanded)}>
                  {expanded ? 'Show fewer' : 'More continuations'}
                </button>
              )}
            </>
          ) : (
            <p>
              {!fen
                ? 'Waiting for a study position.'
                : study.opening?.error
                  ? 'Opening database unavailable.'
                  : !study.opening
                    ? 'Looking up position…'
                    : 'No book continuations.'}
            </p>
          )}
        </section>
      )}
    </>
  );
}
