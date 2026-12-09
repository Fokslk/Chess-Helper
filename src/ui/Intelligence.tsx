import { maia3 } from '../engine/catalog';
import type { usePrediction } from '../training/use-prediction';
import { sanLine } from '../chess/game';
import { Range } from './components';
import type { Settings } from '../types';
export function Intelligence({
  fen,
  prediction,
  hasHistory,
  settings,
  onSettings,
  hideSelector = false,
}: {
  fen?: string;
  prediction: ReturnType<typeof usePrediction>;
  hasHistory: boolean;
  settings: Settings;
  onSettings: (s: Settings) => void;
  hideSelector?: boolean;
}) {
  const { installed, result, error, retry } = prediction;
  const patch = (change: Partial<Settings>) => onSettings({ ...settings, ...change });
  const modelMode = settings.analysisMode === 'human';
  return (
    <div className="intelligence">
      {!hideSelector && (
        <label className="setting-row">
          <strong>Move suggestions</strong>
          <select
            aria-label="Move suggestions"
            value={settings.analysisMode}
            onChange={(e) => patch({ analysisMode: e.target.value as Settings['analysisMode'] })}
          >
            <option value="engine">Best move · Stockfish</option>
            <option value="style">Playstyle match</option>
            <option value="human">Human-like · Maia3</option>
          </select>
        </label>
      )}
      {modelMode && !installed && installed !== undefined && !error && (
        <p className="panel-note" role="status">
          Import the verified Maia3 ONNX file in Engine settings to use this mode.
        </p>
      )}
      {modelMode && installed === undefined && !error && (
        <p className="panel-note" role="status">
          Checking Maia3 availability…
        </p>
      )}
      {modelMode && installed && (
        <>
          <Range
            label="Target player rating"
            min={maia3.ratingRange.min}
            max={maia3.ratingRange.max}
            step={100}
            value={settings.humanRating}
            onChange={(n) => patch({ humanRating: n })}
          />
          <p className="panel-note">
            {settings.humanRating < 1200 ? '◔' : settings.humanRating < 2000 ? '◑' : '◕'}{' '}
            Rating-conditioned human prediction, not verified opponent strength.{' '}
            {hasHistory ? 'Available game history' : 'Current position padded to 8 frames'}. Extreme
            ratings are extrapolations.
          </p>
          <label className="setting-row">
            <strong>Compare with objective engine</strong>
            <input
              type="checkbox"
              checked={settings.humanComparison}
              onChange={(e) => patch({ humanComparison: e.target.checked })}
            />
          </label>
          {!result && !error && fen && settings.enabled && (
            <p role="status" className="panel-note">
              Loading and verifying {maia3.name}…
            </p>
          )}
          {result && (
            <>
              <small className="human-key" data-testid="human-latency">
                {maia3.name} human policy · {result.ms.toFixed(1)} ms
              </small>
              <div className="human-moves">
                {result.moves.slice(0, settings.multiPv).map((m) => (
                  <div key={m.move}>
                    <b>{sanLine(fen!, [m.move])[0]}</b>
                    <span data-probability={m.probability}>
                      {(m.probability * 100).toFixed(1)}% human probability
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
          {settings.humanComparison && (
            <p className="panel-note">
              <span className="human-key">Purple</span> human probability · Engine color objective
              evaluation
            </p>
          )}
        </>
      )}
      {modelMode && error && (
        <>
          <p className="error" role="alert">
            {error}
          </p>
          <button className="soft-button" onClick={retry}>
            Retry Human mode
          </button>
        </>
      )}
    </div>
  );
}
