import { useState } from 'react';
import type { Analysis, Settings } from '../types';
import { Evaluation } from './Evaluation';
import { legalLine } from '../chess/game';
import { Board } from './Board';
import { CopyText } from './CopyText';

export function Variations({
  analysis,
  settings,
  compact = false,
  side = 'white',
}: {
  analysis?: Analysis;
  settings: Settings;
  compact?: boolean;
  side?: 'white' | 'black';
}) {
  const [peek, setPeek] = useState<{
    root: string;
    fen: string;
    key: string;
    title: string;
    pinned: boolean;
  }>();
  const rows = analysis?.variations.filter((v) => v?.moves.length).slice(0, settings.multiPv) || [];
  const preview = peek?.root === analysis?.fen ? peek : undefined;
  if (!settings.showPv) return null;
  const clear = () => setPeek((current) => (current?.pinned ? current : undefined));
  return (
    <div
      className={`variations ${compact ? 'compact' : ''}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setPeek(undefined);
      }}
    >
      {analysis && rows.length ? (
        rows.map((v, i) => {
          const line = legalLine(analysis.fen, v.moves);
          return (
            <div className="variation" key={v.rank}>
              <span className={`pv-rank rank-${i}`}>{i + 1}</span>
              <div>
                <div className="pv-heading">
                  <b>{line[0]?.san || v.moves[0]}</b>
                  <small>depth {v.depth}</small>
                  <Evaluation value={v} settings={settings} side={side} />
                </div>
                <p className="pv-moves">
                  {line.map((ply, index) => {
                    const key = `${v.moves[0]}:${index}:${ply.uci}`;
                    const show = (pinned: boolean) => {
                      const value = {
                        root: analysis.fen,
                        fen: ply.fen,
                        title: `After ${ply.san} · ply ${index + 1}`,
                        key,
                        pinned,
                      };
                      setPeek((old) =>
                        pinned && old?.pinned && old.key === key ? undefined : value,
                      );
                    };
                    return (
                      <button
                        type="button"
                        key={key}
                        className="pv-move"
                        aria-label={`Preview ${ply.san}, ply ${index + 1}`}
                        aria-pressed={!!preview?.pinned && preview.key === key}
                        onPointerEnter={() => {
                          if (!peek?.pinned) show(false);
                        }}
                        onPointerLeave={clear}
                        onFocus={(e) => {
                          if (e.currentTarget.matches(':focus-visible')) show(false);
                        }}
                        onBlur={clear}
                        onClick={() => show(true)}
                      >
                        {ply.san}
                      </button>
                    );
                  })}
                </p>
                {line.length > 0 && (
                  <CopyText
                    label={'Copy variation ' + (i + 1)}
                    value={line.map((move) => move.san).join(' ')}
                  />
                )}
              </div>
            </div>
          );
        })
      ) : (
        <div className="empty-state">
          {analysis
            ? 'No further moves to analyze.'
            : settings.enabled
              ? 'Analyze a position to see recommended moves.'
              : 'Analysis is paused.'}
        </div>
      )}
      {preview && (
        <div
          className="variation-preview"
          data-testid="variation-preview"
          aria-label={preview.title}
        >
          <b>{preview.title}</b>
          <Board
            fen={preview.fen}
            side={side}
            settings={{ ...settings, evaluationBar: false }}
            locked
          />
        </div>
      )}
    </div>
  );
}
