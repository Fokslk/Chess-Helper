import type { Settings } from '../types';
export type PerformanceProfile = 'battery' | 'balanced' | 'performance';
export const profiles = {
  battery: { label: 'Battery Saver', idleMs: 0 },
  balanced: { label: 'Balanced', idleMs: 15000 },
  performance: { label: 'Performance', idleMs: 60000 },
} as const;

export function searchBudget(
  profile: PerformanceProfile,
  depth: number,
  threads: number,
  hashMb: number,
) {
  if (profile === 'battery') return { depth: Math.min(depth || 14, 14), threads: 1, hashMb: 16 };
  if (profile === 'performance') return { depth, threads, hashMb: Math.max(64, hashMb) };
  return { depth, threads, hashMb };
}
