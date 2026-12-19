import { describe, expect, it } from 'vitest';
import { publicPhotoUrl } from './photoUrl';

describe('publicPhotoUrl', () => {
  it('moves old Tailscale photo URLs to the CDN', () => {
    expect(publicPhotoUrl('https://ugreen-nas.tail20bf1.ts.net/photos/e1/g1/1_a.jpeg'))
      .toBe('https://cdn.savetheday.io/photos/e1/g1/1_a.jpeg');
  });

  it('leaves CDN, other hosts and non-photo paths alone', () => {
    for (const u of [
      'https://cdn.savetheday.io/photos/e1/g1/1_a.jpeg',
      'https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg',
      'https://ugreen-nas.tail20bf1.ts.net/upload',
      '',
      undefined,
      'not a url',
    ]) expect(publicPhotoUrl(u)).toBe(u);
  });
});
