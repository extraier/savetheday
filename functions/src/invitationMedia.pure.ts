// Couple-supplied invitation media: cover photo, story photos and an
// optional music track. Pure helpers (no firebase-admin) so they can be
// unit-tested. Files live under a per-event folder that storage rules keep
// closed; guests open each file through its download-token URL, which only
// the published invitation carries. Only Cloud Functions write there.

import { cleanText } from './guestExperience.pure';

export type MediaKind = 'image' | 'audio';

export const MEDIA_LIMITS: Record<MediaKind, number> = {
  image: 1_500_000,
  audio: 6_000_000,
};
export const MAX_STORY_PHOTOS = 9;
export const STORY_TITLE_MAX = 40;
export const STORY_TEXT_MAX = 1200;
export const MUSIC_TITLE_MAX = 60;

export function mediaFolder(ownerUid: string, eventId: string): string {
  return `invitation-public/${ownerUid}/${eventId}/`;
}

/**
 * Work out the real file type from its first bytes, not from what the
 * client says. Returns the content type and extension, or null.
 */
export function sniffMedia(buf: Uint8Array): { kind: MediaKind; contentType: string; ext: string } | null {
  const at = (i: number) => buf[i];
  const ascii = (from: number, to: number) => String.fromCharCode(...buf.slice(from, to));
  if (buf.length < 12) return null;
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return { kind: 'image', contentType: 'image/jpeg', ext: 'jpg' };
  if (at(0) === 0x89 && ascii(1, 4) === 'PNG') return { kind: 'image', contentType: 'image/png', ext: 'png' };
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return { kind: 'image', contentType: 'image/webp', ext: 'webp' };
  if (ascii(0, 3) === 'ID3' || (at(0) === 0xff && (at(1) & 0xe0) === 0xe0)) return { kind: 'audio', contentType: 'audio/mpeg', ext: 'mp3' };
  if (ascii(4, 8) === 'ftyp' && /^(M4A |mp42|isom|M4B |dash)/.test(ascii(8, 12))) return { kind: 'audio', contentType: 'audio/mp4', ext: 'm4a' };
  return null;
}

/**
 * A media URL is accepted only if it points at this event's own folder in
 * this project's bucket. Anything else (another event, another site) is
 * dropped.
 */
export function ownMediaUrl(value: unknown, bucket: string, ownerUid: string, eventId: string): string | null {
  const text = cleanText(value, 600);
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const prefix = `/v0/b/${bucket}/o/`;
  if (url.protocol !== 'https:' || url.hostname !== 'firebasestorage.googleapis.com' || !url.pathname.startsWith(prefix)) return null;
  let path: string;
  try {
    path = decodeURIComponent(url.pathname.slice(prefix.length));
  } catch {
    return null;
  }
  const folder = mediaFolder(ownerUid, eventId);
  if (!path.startsWith(folder) || path.includes('..') || !/^[\w.-]+$/.test(path.slice(folder.length))) return null;
  const token = url.searchParams.get('token') ?? '';
  if (!TOKEN.test(token)) return null;
  return mediaUrl(bucket, path, token);
}

const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Download URL for a stored file and its access token. */
export function mediaUrl(bucket: string, path: string, token: string): string {
  return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}

/** Storage path behind an accepted media URL. */
export function mediaPathOf(url: string, bucket: string): string {
  const prefix = `/v0/b/${bucket}/o/`;
  return decodeURIComponent(new URL(url).pathname.slice(prefix.length));
}

export interface InvitationContent {
  coverUrl: string | null;
  story: { title: string; text: string; photos: string[] };
  music: { url: string; title: string } | null;
}

/** Clean what the couple sends before it goes to draft and public. */
export function sanitizeInvitationContent(
  input: unknown,
  bucket: string,
  ownerUid: string,
  eventId: string,
): InvitationContent {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const story = (raw.story && typeof raw.story === 'object' ? raw.story : {}) as Record<string, unknown>;
  const music = (raw.music && typeof raw.music === 'object' ? raw.music : {}) as Record<string, unknown>;
  const own = (v: unknown) => ownMediaUrl(v, bucket, ownerUid, eventId);
  const photos = Array.isArray(story.photos) ? story.photos.map(own).filter((u): u is string => Boolean(u)) : [];
  const musicUrl = own(music.url);
  return {
    coverUrl: own(raw.coverUrl),
    story: {
      title: cleanText(story.title, STORY_TITLE_MAX),
      text: cleanText(story.text, STORY_TEXT_MAX),
      photos: [...new Set(photos)].slice(0, MAX_STORY_PHOTOS),
    },
    music: musicUrl ? { url: musicUrl, title: cleanText(music.title, MUSIC_TITLE_MAX) } : null,
  };
}

/** Every storage path the content still uses. */
export function referencedPaths(content: InvitationContent, bucket: string): Set<string> {
  const urls = [content.coverUrl, ...content.story.photos, content.music?.url].filter((u): u is string => Boolean(u));
  return new Set(urls.map((u) => mediaPathOf(u, bucket)));
}
