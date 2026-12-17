import { phoneKey } from './guestImport';

/** Digits for a wa.me link. Eight digits are a Hong Kong number. */
export function whatsappNumber(phone) {
  const digits = phoneKey(phone);
  return digits.length === 8 ? `852${digits}` : digits;
}

/** Without a number WhatsApp lets the sender pick a contact. */
export function whatsappUrl(phone, text) {
  return `https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(text)}`;
}

export function whatsappText({ guestName, eventName, url, rsvpOpen }) {
  return `${guestName}，您好！誠邀您出席${eventName || '我們的婚禮'}。`
    + `請打開您的專屬電子喜帖${rsvpOpen ? '並回覆出席' : ''}：\n${url}`;
}

/** What has happened to this guest's invitation, newest fact first. */
export function inviteState(guest) {
  if (guest.linkOpenedAt) return { label: '已打開喜帖', tone: 'good' };
  if (guest.inviteStatus === 'sent') return { label: '已寄喜帖', tone: 'info' };
  if (guest.inviteStatus === 'sending' || guest.inviteStatus === 'unknown') {
    return { label: '寄出未確定', tone: 'warn' };
  }
  if (guest.inviteStatus === 'failed') return { label: '喜帖寄唔到', tone: 'bad' };
  if (guest.whatsappOpenedAt) return { label: '已開 WhatsApp', tone: 'info' };
  return null;
}

export const SEND_CHUNK = 20;

/**
 * Send in small calls so one slow request cannot lose the whole run.
 * The server refuses repeats, so stopping halfway is safe. A mail
 * service failure stops the run: the rest would fail the same way.
 */
export async function sendInChunks(ids, sendChunk, onProgress) {
  const totals = { sent: 0, failed: 0, unknown: 0, skipped: 0 };
  for (let i = 0; i < ids.length; i += SEND_CHUNK) {
    const { results, serviceError } = await sendChunk(ids.slice(i, i + SEND_CHUNK));
    results.forEach((r) => { totals[r.status] += 1; });
    onProgress?.({ done: Math.min(ids.length, i + SEND_CHUNK), totals: { ...totals } });
    if (serviceError) return { ...totals, serviceError };
  }
  return totals;
}
