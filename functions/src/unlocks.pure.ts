/**
 * True when `value` is a Firebase Storage download URL for a file in
 * `{folder}/{uid}/`. Download URLs carry the object path URL-encoded
 * (`/o/social-proofs%2F{uid}%2F...`), so the path is decoded before the
 * check; a plain substring test on the raw URL never matches.
 */
export function isOwnUploadUrl(value: unknown, folder: string, uid: string): boolean {
  if (typeof value !== 'string' || value.length > 2000 || !uid) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'firebasestorage.googleapis.com') return false;
  const match = /^\/v0\/b\/[^/]+\/o\/([^/]+)$/.exec(url.pathname);
  if (!match) return false;
  let path: string;
  try {
    path = decodeURIComponent(match[1]);
  } catch {
    return false;
  }
  const prefix = `${folder}/${uid}/`;
  if (!path.startsWith(prefix)) return false;
  const name = path.slice(prefix.length);
  return name.length > 0 && !name.includes('/') && !name.includes('..');
}
