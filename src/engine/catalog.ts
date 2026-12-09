export const engines = {
  lite: {
    name: 'Stockfish 19 Lite',
    version: '19.0.1',
    tier: 'free',
    license: 'GPL-3.0-or-later',
    worker: 'stockfish',
    requirements: 'WASM · one thread',
    benefit: 'Small, fast local analysis.',
  },
  sf18: {
    name: 'Stockfish 18 Lite',
    version: '18.0.8',
    tier: 'free',
    license: 'GPL-3.0-or-later',
    worker: 'stockfish18',
    requirements: 'WASM · one thread',
    benefit: 'An alternative NNUE evaluation and search generation.',
  },
  sf11: {
    name: 'Stockfish 11',
    version: '11.0.0',
    tier: 'free',
    license: 'GPL-3.0-or-later',
    worker: 'stockfish11/stockfish',
    requirements: 'WASM · one thread · bounded searches',
    benefit: 'Classical handcrafted evaluation.',
  },
} as const;

export type EngineId = keyof typeof engines;
export const engineIds = Object.keys(engines) as EngineId[];

export function isEngineId(value: unknown): value is EngineId {
  return typeof value === 'string' && Object.hasOwn(engines, value);
}

export function engineCompatible(_id: EngineId) {
  return true;
}

export function effectiveEngine(id: EngineId): EngineId {
  return isEngineId(id) ? id : 'lite';
}

export type HumanModelId = 'maia3';

export const maia3 = {
  id: 'maia3',
  name: 'Maia3 Small (5M)',
  version: 'b6559de',
  tier: 'free',
  license: 'AGPL-3.0',
  requirements: 'ONNX Runtime WASM · one thread · up to eight positions',
  ratingRange: { min: 0, max: 5000 },
  bytes: 24193094,
} as const;
