import { engineIds, isEngineId } from '../engine/catalog';
import type { PracticeConfig } from './controller';
export const practiceDefaults: PracticeConfig = {
  white: 'human',
  black: 'lite',
  whiteElo: 1600,
  blackElo: 1600,
  whiteMaximum: true,
  blackMaximum: true,
  depth: 8,
  delayMs: 500,
  style: 0,
};
export function practicePreferences(value: unknown): PracticeConfig {
  const v = value as Partial<PracticeConfig> | undefined,
    s = { ...practiceDefaults };
  if (!v || typeof v !== 'object') return s;
  for (const side of ['white', 'black'] as const)
    if (v[side] === 'human' || isEngineId(v[side])) s[side] = v[side]!;
  s.providerStrength = {};
  for (const id of engineIds) {
    const choices = v.providerStrength?.[id];
    for (const side of ['white', 'black'] as const) {
      const setting = choices?.[side];
      if (!setting || !Number.isFinite(setting.value) || typeof setting.maximum !== 'boolean')
        continue;
      (s.providerStrength[id] ||= {})[side] = {
        value: Math.max(0, Math.min(5000, Math.round(setting.value))),
        maximum: setting.maximum,
      };
    }
  }
  for (const key of ['whiteMaximum', 'blackMaximum'] as const)
    if (typeof v[key] === 'boolean') s[key] = v[key];
  for (const [key, min, max] of [
    ['whiteElo', 0, 4000],
    ['blackElo', 0, 4000],
    ['depth', 1, 20],
    ['delayMs', 0, 3000],
    ['style', -100, 100],
  ] as const)
    if (typeof v[key] === 'number' && Number.isFinite(v[key]))
      s[key] = Math.round(Math.max(min, Math.min(max, v[key])));
  return s;
}
