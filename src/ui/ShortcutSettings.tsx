import {
  shortcutActions,
  shortcutKeys,
  type ShortcutAction,
  type ShortcutBindings,
} from '../settings/shortcuts';

export function ShortcutSettings({
  bindings,
  onChange,
}: {
  bindings: ShortcutBindings;
  onChange: (next: ShortcutBindings) => void;
}) {
  return (
    <details>
      <summary>Keyboard shortcuts</summary>
      <p>
        Panel shortcuts use Ctrl + Alt + Shift and an assigned letter. Configure the browser-wide
        open or close shortcut under Extensions → Keyboard shortcuts.
      </p>
      {Object.entries(shortcutActions).map(([id, label]) => {
        const action = id as ShortcutAction;
        return (
          <label className="setting-row" key={id}>
            <strong>{label}</strong>
            <select
              aria-label={label}
              value={bindings[action] || ''}
              onChange={(event) => {
                const key = event.target.value;
                const next = { ...bindings };
                if (key) next[action] = key;
                else delete next[action];
                onChange(next);
              }}
            >
              <option value="">Unassigned</option>
              {shortcutKeys.map((key) => (
                <option
                  key={key}
                  value={key}
                  disabled={key !== bindings[action] && Object.values(bindings).includes(key)}
                >
                  {key}
                </option>
              ))}
            </select>
          </label>
        );
      })}
    </details>
  );
}
