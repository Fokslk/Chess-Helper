import { describe, expect, it } from 'vitest';
import { defaults, sanitize } from '../../src/settings/storage';

describe('settings migration', () => {
  it('defaults to six lines', () => {
    expect(defaults.multiPv).toBe(6);
    expect(sanitize(undefined).multiPv).toBe(6);
  });

  it('migrates old builds that saved the three-line default', () => {
    expect(sanitize({ settingsRevision: 1, multiPv: 3 }).multiPv).toBe(6);
    expect(sanitize({ multiPv: 3 }).multiPv).toBe(6);
  });

  it('keeps an explicit three-line choice made after the migration', () => {
    expect(sanitize({ settingsRevision: 2, multiPv: 3 }).multiPv).toBe(3);
  });

  it('clamps the line count to the supported range', () => {
    expect(sanitize({ settingsRevision: 2, multiPv: 0 }).multiPv).toBe(1);
    expect(sanitize({ settingsRevision: 2, multiPv: 9 }).multiPv).toBe(6);
  });
});
