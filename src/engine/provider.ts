import type { Analysis, Settings } from '../types';
export type { EngineId } from './catalog';
export interface SpinOption {
  min: number;
  max: number;
  default: number;
}
export interface EngineCapabilities {
  threads: SpinOption;
  elo?: SpinOption;
  limitStrength: boolean;
  continuous: boolean;
  skill?: SpinOption;
  multiPv: boolean;
}
export interface ProviderLifecycle {
  readonly identity: { id: string; name: string; version: string };
  init(): Promise<void>;
  stop(): void;
  dispose(): void;
}
export interface EngineProvider extends ProviderLifecycle {
  readonly capabilities: EngineCapabilities;
  init(): Promise<void>;
  analyze(
    fen: string,
    settings: Settings,
    stream?: (analysis: Analysis) => void,
  ): Promise<Analysis>;
  stop(): void;
  dispose(): void;
}
export interface PredictionProvider extends ProviderLifecycle {
  readonly ratingRange: { min: number; max: number };
  predict(
    fen: string,
    rating: number,
    history?: string[],
  ): Promise<{ moves: { move: string; probability: number }[]; ms: number }>;
}
export function parseOption(
  line: string,
): { name: string; spin?: SpinOption; check?: boolean } | undefined {
  const match =
    /^option name (.+) type (spin|check) default (\S+)(?: min (-?\d+) max (-?\d+))?/.exec(line);
  if (!match) return;
  return {
    name: match[1],
    ...(match[2] === 'spin'
      ? { spin: { default: +match[3], min: +match[4], max: +match[5] } }
      : { check: match[3] === 'true' }),
  };
}
