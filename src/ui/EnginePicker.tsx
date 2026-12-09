import { engineIds, engines } from '../engine/catalog';
import type { Settings } from '../types';

export function EnginePicker({
  settings,
  onChange,
}: {
  settings: Settings;
  onChange: (settings: Settings) => void;
}) {
  return (
    <label className="setting-row">
      <strong>Objective engine</strong>
      <select
        aria-label="Analysis engine"
        value={settings.engineId}
        onChange={(e) => onChange({ ...settings, engineId: e.target.value as Settings['engineId'] })}
      >
        {engineIds.map((id) => (
          <option key={id} value={id}>
            {engines[id].name}
          </option>
        ))}
      </select>
    </label>
  );
}
