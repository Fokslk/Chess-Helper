import type { PanelLayout, PanelSection } from '../types';

export const panelTabs: {
  id: PanelSection;
  label: string;
  hint: string;
  icon: string;
}[] = [
  { id: 'Engine', label: 'Analysis', hint: 'Moves & review', icon: 'analysis' },
  { id: 'Overlay', label: 'Display', hint: 'Board & arrows', icon: 'appearance' },
  { id: 'Settings', label: 'Settings', hint: 'Engine & panel', icon: 'settings' },
];
export const panelSections: PanelSection[] = panelTabs.map((tab) => tab.id);
export const defaultLayout: PanelLayout = {
  x: null,
  y: 72,
  width: 432,
  scale: 100,
  height: 640,
  visible: true,
  collapsed: false,
  expanded: false,
  docked: false,
  section: 'Engine',
};
export const panelKey = (hostname: string) => `panel:${hostname}`;
export function sanitizeLayout(value: unknown): PanelLayout {
  const s = { ...defaultLayout };
  if (!value || typeof value !== 'object') return s;
  const v = value as Record<string, unknown>;
  for (const k of ['visible', 'collapsed', 'expanded', 'docked'] as const)
    if (typeof v[k] === 'boolean') s[k] = v[k];
  for (const [k, min, max] of [
    ['x', 0, 20000],
    ['y', 0, 20000],
    ['width', 280, 640],
    ['scale', 80, 120],
    ['height', 280, 1000],
  ] as const) {
    if (typeof v[k] === 'number' && Number.isFinite(v[k]))
      s[k] = Math.round(Math.max(min, Math.min(max, v[k])));
  }
  if (v.x === null && v.width === 324 && v.height === 490) {
    s.width = defaultLayout.width;
    s.height = defaultLayout.height;
  }
  if (panelSections.includes(v.section as PanelSection)) s.section = v.section as PanelSection;
  else if (v.section === 'Analysis') s.section = 'Engine';
  return s;
}
export function panelRect(
  layout: PanelLayout,
  viewport: { width: number; height: number },
  board?: { left: number; right: number; top: number },
) {
  const width = Math.min(layout.width, Math.max(1, viewport.width - 16));
  const height = layout.collapsed
    ? Math.min(52, Math.max(1, viewport.height - 16))
    : Math.min(layout.height + (layout.expanded ? 140 : 0), Math.max(1, viewport.height - 16));
  let x = layout.x ?? viewport.width - width - 20,
    y = layout.y;
  if (layout.docked && board) {
    // Prefer the right gutter, then the left. On narrow screens use a clamped floating panel.
    if (board.right + width + 20 <= viewport.width) x = board.right + 12;
    else if (board.left >= width + 20) x = board.left - width - 12;
    y = board.top;
  }
  return {
    x: Math.max(8, Math.min(viewport.width - width - 8, x)),
    y: Math.max(8, Math.min(viewport.height - height - 8, y)),
    width,
    height,
  };
}
