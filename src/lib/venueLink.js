import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';

/**
 * Address the venue's computer opens. No login needed. Always the
 * public site, so a link copied inside the Android app (whose page
 * origin is not a web address) still opens on any computer.
 */
export function venueUrl(token, origin = 'https://savetheday.io') {
  return token ? `${origin}/?venue-screen=${encodeURIComponent(token)}` : '';
}

export const VENUE_THEMES = [
  { id: 'classic', label: '米白', swatch: '#f4ece0' },
  { id: 'red', label: '中式紅', swatch: '#a51c24' },
  { id: 'pink', label: '粉紅', swatch: '#f6c9d6' },
];

/** action: 'create' | 'revoke' | 'theme'. Returns the token or null. */
export async function setVenueLink({ ownerUid, eventId, action, theme }) {
  const call = httpsCallable(functions, 'setVenueLink');
  const res = await call({ ownerUid, eventId, action, theme });
  return res.data?.token ?? null;
}

export async function getVenueSlideshow(token) {
  const call = httpsCallable(functions, 'getVenueSlideshow');
  const res = await call({ token });
  return {
    title: res.data?.title || '',
    slides: Array.isArray(res.data?.slides) ? res.data.slides : [],
    theme: res.data?.theme || 'classic',
  };
}

/**
 * Next slide order: keeps the current slide in place when the list
 * refreshes, so a new upload does not jump the screen.
 */
export function nextIndex(slides, currentId) {
  if (!slides.length) return 0;
  const at = slides.findIndex((s) => `${s.kind}:${s.id}` === currentId);
  return at < 0 ? 0 : (at + 1) % slides.length;
}
