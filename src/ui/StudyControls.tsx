import { effectivePlaystyle, playstyles } from '../training/playstyles';
import type { Settings } from '../types';
import { Icon } from './components';

export function ModeSelectors({
  value,
  onChange,
  reviewOpen = false,
  onReview,
}: {
  value: Settings['analysisMode'];
  reviewOpen?: boolean;
  onReview?: () => void;
  onChange: (value: Settings['analysisMode']) => void;
}) {
  const modes = [
    { id: 'engine', label: 'Best move', title: 'Show the strongest local Stockfish move' },
    { id: 'human', label: 'Human', title: 'Predict a move a human would play' },
    { id: 'style', label: 'Style', title: 'Show a move that fits your playstyle' },
  ] as const;
  return (
    <div className="study-mode-selectors" role="group" aria-label="Move suggestions and review">
      {modes.map((mode) => (
        <button
          key={mode.id}
          className={`study-chip ${mode.id}`}
          aria-pressed={!reviewOpen && mode.id === value}
          title={mode.title}
          onClick={() => onChange(mode.id)}
        >
          <Icon name={mode.id} size={18} />
          {mode.label}
        </button>
      ))}
      {onReview && (
        <button
          className="study-chip game-review-mode"
          aria-pressed={reviewOpen}
          title="Open game review"
          onClick={onReview}
        >
          <Icon name="review" size={18} />
          Review
        </button>
      )}
    </div>
  );
}

export function StudySwitch({
  label,
  value,
  onChange,
  icon,
  title,
}: {
  label: string;
  value: boolean;
  onChange: () => void;
  icon: string;
  title: string;
}) {
  return (
    <button
      className={`study-chip ${icon} ${value ? 'active' : ''}`}
      aria-pressed={value}
      onClick={onChange}
      title={title}
    >
      <Icon name={icon} size={14} />
      {label}
    </button>
  );
}

export function PlaystyleControl({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const selected = effectivePlaystyle(value);
  return (
    <div>
      <div className="playstyle-grid" role="group" aria-label="Playstyle">
        {playstyles.map(([name, description, icon]) => (
          <button
            type="button"
            key={name}
            className="playstyle-card"
            aria-pressed={name === selected}
            aria-label={name}
            title={description}
            onClick={() => onChange(name)}
          >
            <Icon name={icon} size={16} />
            <span>{name}</span>
          </button>
        ))}
      </div>
      <p className="panel-note">{playstyles.find(([name]) => name === selected)?.[1]}</p>
    </div>
  );
}
