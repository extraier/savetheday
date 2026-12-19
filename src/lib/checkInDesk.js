// Check-in desk helpers: per-table attendance, phone search, cash 人情.

/** Table label on a guest row (live data uses tableNumber). */
function tableOf(guest) {
  const raw = guest?.tableNumber ?? guest?.table ?? '';
  return String(raw).trim();
}

/**
 * Arrived / expected per table, one person per guest row (the same count
 * as the 已報到 counter). Guests who declined are not expected, but count
 * if they turn up anyway. Tables sort naturally (2 before 10); guests
 * without a table come last as 未分配.
 */
export function tableAttendance(guests) {
  const tables = new Map();
  let arrived = 0;
  let expected = 0;
  for (const g of guests || []) {
    const isExpected = g.rsvpStatus !== 'declined' || g.hasAttended === true;
    if (!isExpected) continue;
    const label = tableOf(g) || '未分配';
    if (!tables.has(label)) tables.set(label, { table: label, arrived: 0, expected: 0 });
    const row = tables.get(label);
    row.expected += 1;
    expected += 1;
    if (g.hasAttended) {
      row.arrived += 1;
      arrived += 1;
    }
  }
  const rows = [...tables.values()].sort((a, b) => {
    if (a.table === '未分配') return 1;
    if (b.table === '未分配') return -1;
    return a.table.localeCompare(b.table, 'zh-HK', { numeric: true });
  });
  return { rows, arrived, expected, percent: expected ? Math.round((arrived / expected) * 100) : 0 };
}

/** Typed digits, ignoring spaces and a leading +852. */
export function phoneQueryDigits(query) {
  const digits = String(query || '').replace(/\D/g, '');
  return digits.length > 8 && digits.startsWith('852') ? digits.slice(3) : digits;
}

export const PHONE_SEARCH_MIN_DIGITS = 4;

/** Whole HK dollars typed at the desk → integer cents, or null. */
export function cashGiftCents(input) {
  const text = String(input || '').replace(/[,\s$]/g, '').replace(/^HK/i, '');
  if (!/^\d{1,6}$/.test(text)) return null;
  const dollars = Number(text);
  if (dollars < 1 || dollars > 100000) return null;
  return dollars * 100;
}

// Server calls. Kept here so the scanner screen stays easy to test.
export async function findGuestIdsByPhone({ ownerUid, eventId, query }) {
  const [{ httpsCallable }, { functions }] = await Promise.all([import('firebase/functions'), import('./firebase')]);
  const result = await httpsCallable(functions, 'findGuestsByPhone')({ ownerUid, eventId, query });
  return Array.isArray(result.data?.ids) ? result.data.ids : [];
}

export async function recordCashGift({ ownerUid, eventId, guestId, amountCents }) {
  const [{ httpsCallable }, { functions }] = await Promise.all([import('firebase/functions'), import('./firebase')]);
  const result = await httpsCallable(functions, 'recordCashGift')({ ownerUid, eventId, guestId, amountCents });
  return result.data;
}
