import { describe, expect, it } from 'vitest';
import {
  MAX_STORY_PHOTOS,
  ownMediaUrl,
  referencedPaths,
  sanitizeInvitationContent,
  sniffMedia,
} from '../src/invitationMedia.pure';

const B = 'demo-bucket.appspot.com';
const T = '0f8b3c1e-2d4a-4b6c-9e8f-a1b2c3d4e5f6';
const url = (path: string, token = T) => `https://firebasestorage.googleapis.com/v0/b/${B}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
const own = (name: string) => url(`invitation-public/o1/e1/${name}`);
const bytes = (...head: number[]) => Uint8Array.from([...head, ...new Array(16).fill(0)]);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

describe('sniffMedia', () => {
  it('reads the type from the bytes', () => {
    expect(sniffMedia(bytes(0xff, 0xd8, 0xff, 0xe0))).toMatchObject({ kind: 'image', ext: 'jpg' });
    expect(sniffMedia(bytes(0x89, ...ascii('PNG')))).toMatchObject({ kind: 'image', ext: 'png' });
    expect(sniffMedia(bytes(...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP')))).toMatchObject({ ext: 'webp' });
    expect(sniffMedia(bytes(...ascii('ID3'), 4))).toMatchObject({ kind: 'audio', ext: 'mp3' });
    expect(sniffMedia(bytes(0, 0, 0, 0x20, ...ascii('ftypM4A ')))).toMatchObject({ kind: 'audio', ext: 'm4a' });
  });

  it('refuses anything else, including SVG and HTML', () => {
    expect(sniffMedia(Uint8Array.from(ascii('<svg xmlns="http://www.w3.org/2000/svg">')))).toBeNull();
    expect(sniffMedia(Uint8Array.from(ascii('<!doctype html><html>')))).toBeNull();
    expect(sniffMedia(bytes(0xff))).toBeNull();
    expect(sniffMedia(new Uint8Array(4))).toBeNull();
  });
});

describe('ownMediaUrl', () => {
  it('keeps only files in this event folder of this bucket', () => {
    expect(ownMediaUrl(own('a.jpg'), B, 'o1', 'e1')).toBe(own('a.jpg'));
    expect(ownMediaUrl(url('invitation-public/o1/e2/a.jpg'), B, 'o1', 'e1')).toBeNull();
    expect(ownMediaUrl(url('red-packets/o1/e1/q/a.jpg'), B, 'o1', 'e1')).toBeNull();
    expect(ownMediaUrl(own('a.jpg').replace(B, 'other.appspot.com'), B, 'o1', 'e1')).toBeNull();
    expect(ownMediaUrl(url('invitation-public/o1/e1/../e2/a.jpg'), B, 'o1', 'e1')).toBeNull();
    expect(ownMediaUrl('https://example.com/a.jpg', B, 'o1', 'e1')).toBeNull();
    expect(ownMediaUrl('javascript:alert(1)', B, 'o1', 'e1')).toBeNull();
    expect(ownMediaUrl(url('invitation-public/o1/e1/a.jpg', ''), B, 'o1', 'e1')).toBeNull();
    expect(ownMediaUrl(url('invitation-public/o1/e1/a.jpg', 'x&evil=1'), B, 'o1', 'e1')).toBeNull();
  });
});

describe('sanitizeInvitationContent', () => {
  it('cleans text, drops foreign urls, removes repeats and caps photos', () => {
    const photos = Array.from({ length: 12 }, (_, i) => own(`p${i}.jpg`));
    const c = sanitizeInvitationContent({
      coverUrl: own('c.jpg'),
      story: { title: '  我們的故事  ', text: 'x'.repeat(2000), photos: [own('p0.jpg'), 'https://example.com/z.jpg', ...photos] },
      music: { url: own('m.mp3'), title: '歌' },
    }, B, 'o1', 'e1');
    expect(c.coverUrl).toBe(own('c.jpg'));
    expect(c.story.title).toBe('我們的故事');
    expect(c.story.text).toHaveLength(1200);
    expect(c.story.photos).toHaveLength(MAX_STORY_PHOTOS);
    expect(c.story.photos[0]).toBe(own('p0.jpg'));
    expect(c.music).toEqual({ url: own('m.mp3'), title: '歌' });
    expect([...referencedPaths(c, B)]).toContain('invitation-public/o1/e1/m.mp3');
  });

  it('returns empty content for junk', () => {
    expect(sanitizeInvitationContent(null, B, 'o1', 'e1')).toEqual({ coverUrl: null, story: { title: '', text: '', photos: [] }, music: null });
  });
});
