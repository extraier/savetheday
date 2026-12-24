// Public links to Storage objects that go through Firebase Storage rules.
//
// `https://storage.googleapis.com/<bucket>/<path>` only works while the
// bucket grants allUsers roles/storage.objectViewer, and that grant opens
// every object, not just public folders. The Firebase download endpoint
// below checks storage.rules instead, so only folders with
// `allow read: if true` (invitation templates, vendor portfolios) are
// public, and the bucket-wide grant can be removed.

/** Folders whose storage.rules allow public read. */
export const RULES_PUBLIC_PREFIXES = ['invitation-templates/', 'vendors/'] as const;

export function isRulesPublicPath(objectPath: string): boolean {
  if (objectPath.startsWith('invitation-templates/')) return !objectPath.slice(21).includes('/');
  // vendors/{vendorId}/portfolio/{fileName}
  return /^vendors\/[^/]+\/portfolio\/[^/]+$/.test(objectPath);
}

export function rulesPublicUrl(bucket: string, objectPath: string): string {
  return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(objectPath)}?alt=media`;
}

export type UrlRewrite =
  | { kind: 'rewrite'; url: string }
  | { kind: 'not-public'; objectPath: string }
  | { kind: 'other-bucket' }
  | { kind: 'not-gcs' };

/**
 * Turn an old `storage.googleapis.com/<bucket>/<path>` link into the
 * rules-checked form. Links to objects outside the public folders are
 * reported, not rewritten: they would stop working once the bucket grant
 * is removed, and need a different fix.
 */
export function rewriteGcsUrl(value: string, buckets: readonly string[]): UrlRewrite {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { kind: 'not-gcs' };
  }
  if (url.protocol !== 'https:' || url.hostname !== 'storage.googleapis.com') return { kind: 'not-gcs' };
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return { kind: 'not-gcs' };
  const [bucket, ...rest] = parts;
  if (!buckets.includes(bucket)) return { kind: 'other-bucket' };
  const objectPath = rest.map((p) => decodeURIComponent(p)).join('/');
  if (!isRulesPublicPath(objectPath)) return { kind: 'not-public', objectPath };
  return { kind: 'rewrite', url: rulesPublicUrl(bucket, objectPath) };
}
