import { rsvpInvitations } from './rsvp';

// Numbers for the couple's overview card. One count per invitation (a
// family is one invitation), the same way the guest list RSVP summary
// counts, so the two never disagree.
//
//   attending / declined  replied
//   viewed                not replied, but the personal link was opened
//   pending               not replied and not opened
export function weddingOverview(guests, photos) {
  const counts = { attending: 0, declined: 0, viewed: 0, pending: 0 };
  let heads = 0;
  for (const entry of rsvpInvitations(guests || [])) {
    heads += entry.heads;
    if (entry.status === 'attending' || entry.status === 'declined') counts[entry.status] += 1;
    else if (entry.guest.linkOpenedAt) counts.viewed += 1;
    else counts.pending += 1;
  }
  const invitations = counts.attending + counts.declined + counts.viewed + counts.pending;
  const messages = (guests || []).filter((g) => typeof g.guestMessage === 'string' && g.guestMessage.trim()).length;
  return { counts, invitations, heads, messages, photos: (photos || []).length };
}

export const OVERVIEW_SEGMENTS = [
  { key: 'attending', label: '出席', labelEn: 'Attending', color: '#059669' },
  { key: 'declined', label: '唔出席', labelEn: 'Not attending', color: '#94a3b8' },
  { key: 'viewed', label: '已打開未回覆', labelEn: 'Opened, no reply', color: '#6366f1' },
  { key: 'pending', label: '未回覆', labelEn: 'No reply yet', color: '#f59e0b' },
];

/** SVG arc segments (stroke-dasharray) for a ring of circumference `c`. */
export function ringSegments(counts, c) {
  const total = OVERVIEW_SEGMENTS.reduce((sum, s) => sum + (counts[s.key] || 0), 0);
  if (total === 0) return [];
  let offset = 0;
  return OVERVIEW_SEGMENTS.filter((s) => counts[s.key] > 0).map((s) => {
    const length = (counts[s.key] / total) * c;
    const seg = { ...s, length, offset };
    offset += length;
    return seg;
  });
}
