/** Merchant id from /shop/<id>, or ''. functions/src/vendorApprovalEmail.ts builds the link. */
export function vendorIdFromPath(pathname) {
  const match = /^\/shop\/([^/]+)\/?$/.exec(String(pathname || ''));
  if (!match) return '';
  try {
    const id = decodeURIComponent(match[1]);
    return id.includes('/') || id === '.' || id === '..' ? '' : id;
  } catch {
    return '';
  }
}
