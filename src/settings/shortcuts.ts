export const shortcutActions = {
  collapse: 'Collapse or expand panel',
  mode: 'Next study mode',
  analysis: 'Pause or resume analysis',
  arrows: 'Toggle arrows',
  lines: 'Toggle variations',
  evaluation: 'Toggle evaluation bar',
  previous: 'Previous variation move',
  next: 'Next variation move',
  settings: 'Open settings',
} as const;
export type ShortcutAction = keyof typeof shortcutActions;
export type ShortcutBindings = Partial<Record<ShortcutAction, string>>;
export const shortcutKeys = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
export function sanitizeShortcuts(value: unknown): ShortcutBindings {
  if (!value || typeof value !== 'object') return {};
  const used = new Set<string>();
  const safe: ShortcutBindings = {};
  for (const action of Object.keys(shortcutActions) as ShortcutAction[]) {
    const key = (value as ShortcutBindings)[action];
    if (typeof key !== 'string' || !shortcutKeys.includes(key) || used.has(key)) continue;
    safe[action] = key;
    used.add(key);
  }
  return safe;
}
export function shortcutAction(
  event: KeyboardEvent,
  bindings: ShortcutBindings,
): ShortcutAction | undefined {
  if (
    !event.ctrlKey ||
    !event.altKey ||
    !event.shiftKey ||
    event.metaKey ||
    event.isComposing ||
    event.repeat ||
    event.defaultPrevented
  )
    return;
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest('input,textarea,select,[contenteditable],[role=textbox]')) return;
  const key = event.key.toUpperCase();
  return (Object.keys(bindings) as ShortcutAction[]).find((action) => bindings[action] === key);
}
