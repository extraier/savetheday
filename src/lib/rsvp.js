// Shared RSVP helpers for the guest portal, the guest list and the
// seating planner. Server rules live in functions/src/guestExperience.

const REPLIED = new Set(['attending', 'declined']);

/** Epoch ms of a stored deadline, or null when there is none. */
export function rsvpDeadlineMs(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return value;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (typeof value.seconds === 'number') return value.seconds * 1000;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

/** YYYY-MM-DD of a deadline in Hong Kong, for the settings form. */
export function rsvpDeadlineDay(value) {
  const ms = rsvpDeadlineMs(value);
  if (ms === null) return '';
  return new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);
}

export function rsvpDeadlineLabel(value) {
  const day = rsvpDeadlineDay(value);
  if (!day) return '';
  const [year, month, date] = day.split('-').map(Number);
  return `${year}年${month}月${date}日`;
}

/** Error text for a failed reply, in the portal's wording. */
export function rsvpErrorText(error) {
  const code = String(error?.code || '').replace('functions/', '');
  // A network timeout carries the same code, so check the message too.
  if (code === 'deadline-exceeded' && /deadline passed/i.test(error?.message || '')) {
    return '回覆期限已過，未能更改。如有需要，請直接聯絡新人。';
  }
  if (code === 'failed-precondition') return '新人暫時未開放網上回覆，請直接聯絡新人。';
  if (code === 'permission-denied' || code === 'not-found') {
    return '此連結未能用作回覆，請重新打開新人發給您的專屬連結。';
  }
  if (code === 'invalid-argument') return '回覆內容未能接受，請重新整理頁面後再試。';
  return '未能送出回覆，請檢查網絡後再試。';
}

/**
 * One entry per invitation. A family shares its parent's row: when the
 * parent replied, that reply covers everyone, so members who also
 * replied from their own link are not counted twice. Walk-ins were
 * never invited and are left out.
 */
export function rsvpInvitations(guests) {
  const invited = guests.filter((g) => g.source !== 'walk-in');
  const parents = new Set(invited.filter((g) => g.isHouseholdParent).map((g) => g.guestId));
  const isMember = (g) => g.householdId && g.householdId !== g.guestId && parents.has(g.householdId);

  return invited.filter((g) => !isMember(g)).map((g) => {
    if (REPLIED.has(g.rsvpStatus)) {
      return { guest: g, group: g.group || '其他', status: g.rsvpStatus, heads: attendingHeads(g) };
    }
    const members = g.isHouseholdParent
      ? invited.filter((m) => isMember(m) && m.householdId === g.guestId)
      : [];
    const heads = members.reduce((sum, m) => sum + attendingHeads(m), 0);
    const allReplied = members.length > 0 && members.every((m) => REPLIED.has(m.rsvpStatus));
    let status = 'pending';
    if (allReplied) status = heads > 0 ? 'attending' : 'declined';
    return { guest: g, group: g.group || '其他', status, heads };
  });
}

export function attendingHeads(guest) {
  if (guest.rsvpStatus !== 'attending') return 0;
  return Number.isInteger(guest.rsvpPartySize) && guest.rsvpPartySize > 0 ? guest.rsvpPartySize : 1;
}

/** Totals plus one row per group, in the order groups first appear. */
export function rsvpSummary(guests) {
  const empty = () => ({ invitations: 0, replied: 0, pending: 0, declined: 0, heads: 0 });
  const total = empty();
  const groups = new Map();
  for (const entry of rsvpInvitations(guests)) {
    if (!groups.has(entry.group)) groups.set(entry.group, { group: entry.group, ...empty() });
    for (const row of [total, groups.get(entry.group)]) {
      row.invitations += 1;
      row.heads += entry.heads;
      if (entry.status === 'pending') row.pending += 1;
      else row.replied += 1;
      if (entry.status === 'declined') row.declined += 1;
    }
  }
  return { total, groups: [...groups.values()] };
}
