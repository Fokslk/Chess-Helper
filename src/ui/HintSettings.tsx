import type { Settings } from '../types';
import { Toggle } from './components';
export function HintSettings({
  settings,
  onSettings,
}: {
  settings: Settings;
  onSettings: (s: Settings) => void;
}) {
  return (
    <>
      <label className="setting-row">
        <strong>Hint mode</strong>
        <select
          aria-label="Overlay mode"
          value={settings.overlayMode}
          onChange={(e) =>
            onSettings({ ...settings, overlayMode: e.target.value as Settings['overlayMode'] })
          }
        >
          <option value="arrows">Full arrows</option>
          <option value="piece">Piece only</option>
          <option value="destination">Destination only</option>
          <option value="hidden">Hidden</option>
        </select>
      </label>
      <Toggle
        label="Opponent threats in best continuation"
        value={settings.threats}
        onChange={(v) => onSettings({ ...settings, threats: v })}
      />
    </>
  );
}
