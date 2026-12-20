import { describe, expect, it } from 'vitest';
import { buildSlides, venuePhotoUrl, VENUE_TOKEN_PATTERN } from '../src/venueSlideshow.pure';

describe('venue slideshow', () => {
  it('shows photos and messages, newest first, and leaves out hidden ones', () => {
    const slides = buildSlides(
      [
        { id: 'p1', url: 'https://cdn.savetheday.io/photos/e/g/1.jpg', uploaderName: '甲', createdAt: 100 },
        { id: 'p2', url: 'https://cdn.savetheday.io/photos/e/g/2.jpg', uploaderName: '乙', createdAt: 300, hidden: true },
      ],
      [
        { id: 'g1', name: '丙', guestMessage: '  百年好合  ', guestMessageUpdatedAt: { toMillis: () => 200 }, phone: '9999' },
        { id: 'g2', name: '丁', guestMessage: '收埋', guestMessageHidden: true },
        { id: 'g3', name: '戊', guestMessage: '   ' },
      ],
    );
    expect(slides.map((s) => s.id)).toEqual(['g1', 'p1']);
    expect(slides[0]).toEqual({ kind: 'message', id: 'g1', name: '丙', text: '百年好合', at: 200 });
    expect(JSON.stringify(slides)).not.toContain('9999');
  });

  it('only passes https photo URLs, moving old NAS hosts to the CDN', () => {
    expect(venuePhotoUrl('https://ugreen-nas.tail20bf1.ts.net/photos/e/g/1.jpg')).toBe('https://cdn.savetheday.io/photos/e/g/1.jpg');
    expect(venuePhotoUrl('http://cdn.savetheday.io/photos/e/g/1.jpg')).toBeNull();
    expect(venuePhotoUrl('javascript:alert(1)')).toBeNull();
    expect(buildSlides([{ id: 'p', url: 'javascript:alert(1)', createdAt: 1 }], [])).toEqual([]);
  });

  it('accepts only 32-character url-safe tokens', () => {
    expect(VENUE_TOKEN_PATTERN.test('a'.repeat(32))).toBe(true);
    expect(VENUE_TOKEN_PATTERN.test('a'.repeat(31))).toBe(false);
    expect(VENUE_TOKEN_PATTERN.test(`${'a'.repeat(30)}/x`)).toBe(false);
  });
});
