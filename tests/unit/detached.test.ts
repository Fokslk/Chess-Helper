import { describe, expect, it } from 'vitest';
import { detachedSource } from '../../src/runtime/detached';

describe('detached panel source', () => {
  it('accepts only a positive tab id', () => {
    expect(detachedSource('42')).toBe(42);
    expect(detachedSource('0')).toBeUndefined();
    expect(detachedSource('-3')).toBeUndefined();
    expect(detachedSource('1.5')).toBeUndefined();
    expect(detachedSource('abc')).toBeUndefined();
    expect(detachedSource(null)).toBeUndefined();
    expect(detachedSource('9999999999')).toBeUndefined();
  });
});
