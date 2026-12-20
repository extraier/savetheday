/**
 * Venue slideshow: what a no-login venue screen may show. Guest photos
 * and guest messages ("給新人的心意") that the couple has not hidden.
 * Only display fields leave the server: no phone, email, table or gift.
 */

export const VENUE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;
export const MAX_SLIDES = 200;
export const VENUE_THEMES = ['classic', 'red', 'pink'] as const;
export type VenueTheme = (typeof VENUE_THEMES)[number];
export const venueTheme = (value: unknown): VenueTheme =>
  (VENUE_THEMES as readonly unknown[]).includes(value) ? (value as VenueTheme) : 'classic';
const CDN = 'https://cdn.savetheday.io';

export type Slide =
  | { kind: 'photo'; id: string; url: string; name: string; caption: string; at: number }
  | { kind: 'message'; id: string; name: string; text: string; at: number };

const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

const millis = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const v = value as { toMillis?: () => number } | null;
  return v && typeof v.toMillis === 'function' ? v.toMillis() : 0;
};

/** Public https photo URL, moving old *.ts.net NAS URLs to the CDN. */
export function venuePhotoUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.hostname.endsWith('.ts.net') && url.pathname.startsWith('/photos/')) return `${CDN}${url.pathname}`;
  return url.toString();
}

export function buildSlides(
  photos: Array<Record<string, unknown> & { id: string }>,
  guests: Array<Record<string, unknown> & { id: string }>,
): Slide[] {
  const slides: Slide[] = [];
  for (const p of photos) {
    if (p.hidden === true) continue;
    const url = venuePhotoUrl(p.url);
    if (!url) continue;
    slides.push({
      kind: 'photo',
      id: p.id,
      url,
      name: text(p.uploaderName, 40),
      caption: text(p.caption, 140),
      at: millis(p.createdAt),
    });
  }
  for (const g of guests) {
    if (g.guestMessageHidden === true) continue;
    const message = text(g.guestMessage, 280);
    if (!message) continue;
    slides.push({ kind: 'message', id: g.id, name: text(g.name, 40), text: message, at: millis(g.guestMessageUpdatedAt) });
  }
  return slides.sort((a, b) => b.at - a.at).slice(0, MAX_SLIDES);
}
