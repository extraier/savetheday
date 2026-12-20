import { describe, expect, it, vi } from 'vitest';
vi.mock('./firebase', () => ({ functions: {} }));
const { nextIndex, venueUrl } = await import('./venueLink');

describe('venueLink', () => {
  it('builds the venue address', () => {
    expect(venueUrl('abc', 'https://savetheday.io')).toBe('https://savetheday.io/?venue-screen=abc');
    expect(venueUrl(null)).toBe('');
  });
  it('keeps the place when the list refreshes', () => {
    const s = [{ kind: 'photo', id: 'a' }, { kind: 'message', id: 'b' }];
    expect(nextIndex(s, 'photo:a')).toBe(1);
    expect(nextIndex(s, 'message:b')).toBe(0);
    expect(nextIndex(s, 'gone')).toBe(0);
    expect(nextIndex([], 'x')).toBe(0);
  });
});
