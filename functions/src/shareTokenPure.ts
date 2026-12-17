/**
 * Device limit for verifyShareToken (email invitation link / QR).
 *
 * One invitation link may be opened on up to MAX_SHARE_TOKEN_DEVICES
 * auth uids (phone camera, Gmail in-app browser, Safari, a partner's
 * phone...). Each device gets its own guestLinks/{uid} doc. The same uid
 * may always re-open. A revoked link for this guest blocks new devices.
 */
export const MAX_SHARE_TOKEN_DEVICES = 10;

export function shareTokenReuse(docs: Array<{
  id: string;
  redeemedByUid?: unknown;
  revoked?: unknown;
}>, authUid: string, maxDevices: number = MAX_SHARE_TOKEN_DEVICES): 'taken' | null {
  const others = new Set<string>();
  for (const doc of docs) {
    if (doc.id === authUid) continue;
    if (doc.revoked === true) return 'taken';
    if (typeof doc.redeemedByUid === 'string' && doc.redeemedByUid.length > 0) {
      others.add(doc.redeemedByUid);
    }
  }
  return others.size >= maxDevices ? 'taken' : null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * When a personal link stops working: 30 days after the wedding, so a
 * link sent months ahead still opens on the day. Never under 30 days
 * from now, never over two years. An unreadable date gives 30 days.
 */
export function shareLinkExpiry(eventDate: unknown, nowMs: number): number {
  const day = typeof eventDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(eventDate)
    ? Date.parse(`${eventDate}T23:59:59+08:00`)
    : NaN;
  const wanted = Number.isFinite(day) ? day + 30 * DAY_MS : 0;
  return Math.min(nowMs + 730 * DAY_MS, Math.max(nowMs + 30 * DAY_MS, wanted));
}
