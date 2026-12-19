// Guest photos are served at https://cdn.savetheday.io/photos/<event>/<guest>/<file>.
// The NAS upload server builds URLs from PHOTO_PUBLIC_ORIGIN, which
// defaults to an old Tailscale hostname (*.ts.net) that phones cannot
// reach, so photos showed as blank boxes. Rewrite such URLs to the CDN.
export const PHOTO_CDN_ORIGIN = 'https://cdn.savetheday.io';

export function publicPhotoUrl(value) {
  if (typeof value !== 'string' || !value) return value;
  let url;
  try {
    url = new URL(value);
  } catch {
    return value;
  }
  if (!url.hostname.endsWith('.ts.net') || !url.pathname.startsWith('/photos/')) return value;
  return `${PHOTO_CDN_ORIGIN}${url.pathname}${url.search}`;
}
