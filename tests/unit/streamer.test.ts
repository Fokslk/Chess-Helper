import { describe, expect, it } from 'vitest';
import { streamerModeFrom } from '../../src/settings/streamer';

describe('streamer mode state', () => {
  it('enables only for an explicit true value', () => {
    expect(streamerModeFrom(true)).toBe(true);
    expect(streamerModeFrom(false)).toBe(false);
    expect(streamerModeFrom(undefined)).toBe(false);
    expect(streamerModeFrom('true')).toBe(false);
    expect(streamerModeFrom(1)).toBe(false);
  });
});
