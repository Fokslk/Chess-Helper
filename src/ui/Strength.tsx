import type { SpinOption } from '../engine/provider';
export function Strength({
  range,
  ready,
  value,
  maximum,
  onChange,
  onMaximum,
  label = 'Training Elo',
  calibrated = true,
}: {
  range?: SpinOption;
  ready: boolean;
  value: number;
  maximum: boolean;
  onChange: (n: number) => void;
  onMaximum: (b: boolean) => void;
  label?: string;
  calibrated?: boolean;
}) {
  if (!range)
    return (
      <p className="panel-note">
        {ready
          ? 'This engine has no adjustable playing strength.'
          : 'Reading engine strength controls…'}
      </p>
    );
  const shown = Math.max(range.min, Math.min(range.max, value));
  const step = calibrated ? 100 : 1;
  const set = (n: number) => {
    onChange(Math.max(range.min, Math.min(range.max, n)));
  };
  return (
    <div className="strength">
      <strong>{label}</strong>
      <div className="strength-buttons">
        <button
          type="button"
          aria-label="Jump to minimum"
          title="Jump to minimum"
          onClick={() => set(range.min)}
        >
          «
        </button>
        <button
          type="button"
          aria-label="Decrease rating"
          title="Decrease rating"
          onClick={() => set(shown - step)}
        >
          ‹
        </button>
        <input
          type="number"
          aria-label={label}
          min={range.min}
          max={range.max}
          value={shown}
          onChange={(e) => set(e.target.valueAsNumber || range.min)}
        />
        <button
          type="button"
          aria-label="Increase rating"
          title="Increase rating"
          onClick={() => set(shown + step)}
        >
          ›
        </button>
        <button
          type="button"
          aria-label="Jump to maximum supported rating"
          title="Jump to maximum supported rating"
          onClick={() => set(range.max)}
        >
          »
        </button>
      </div>
      <label>
        <input type="checkbox" checked={maximum} onChange={(e) => onMaximum(e.target.checked)} />{' '}
        Maximum engine strength
      </label>
      <small>
        {calibrated
          ? 'The engine’s practice Elo target.'
          : 'Engine skill level. Elo calibration is unavailable.'}{' '}
        Objective analysis uses maximum strength.
      </small>
    </div>
  );
}
