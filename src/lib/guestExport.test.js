import { describe, expect, it } from 'vitest';
import { GUEST_EXPORT_COLUMNS, guestExportRows, guestMatches, guestsCsv } from './guestExport';

const amy = { name: '陳美美 Amy', email: 'Amy@Example.com', phone: '+852 9123 4567' };

describe('guestMatches', () => {
  it('finds a guest by name, email or phone', () => {
    expect(guestMatches(amy, '')).toBe(true);
    expect(guestMatches(amy, '美美')).toBe(true);
    expect(guestMatches(amy, 'amy@example')).toBe(true);
    expect(guestMatches(amy, '9123 4567')).toBe(true);
    expect(guestMatches(amy, '91234567')).toBe(true);
    expect(guestMatches(amy, '4567')).toBe(true);
    expect(guestMatches(amy, '陳大文')).toBe(false);
    expect(guestMatches(amy, '12')).toBe(false);
    expect(guestMatches({ name: '無電話' }, '9123')).toBe(false);
  });
});

describe('guest export', () => {
  const guests = [
    {
      name: '陳美美', phone: '91234567', email: 'a@example.com', group: '新娘朋友', headCount: 2,
      rsvpStatus: 'attending', rsvpPartySize: 2, rsvpMealChoice: '素食', tableNumber: '3',
      inviteStatus: 'sent', linkOpenedAt: { seconds: 1 }, hasAttended: true, giftAmount: 50000,
    },
    { name: '李小明', group: '同事', rsvpStatus: 'declined', rsvpMealChoice: '牛', rsvpCeremonyStatus: 'attending', inviteStatus: 'failed' },
    { name: '即場', source: 'walk-in' },
  ];

  it('writes one row per invited guest, with labels and no gift amounts', () => {
    const rows = guestExportRows(guests);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(['陳美美', '91234567', 'a@example.com', '新娘朋友', 2, '出席', 2, '素食', '', '3', '已寄出', '是', '是']);
    expect(rows[1]).toEqual(['李小明', '', '', '同事', 1, '唔出席', '', '', '出席', '', '寄唔到', '', '']);
    expect(JSON.stringify(rows)).not.toContain('50000');
    expect(rows[0]).toHaveLength(GUEST_EXPORT_COLUMNS.length);
  });

  it('makes a CSV that Excel opens safely', () => {
    const csv = guestsCsv([{ name: '=HYPERLINK("x")', group: 'a,b' }, { name: '"引號"' }]);
    expect(csv.startsWith('\uFEFF姓名,電話,Email')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"a,b"');
    expect(csv).toContain('"""引號"""');
    expect(csv.endsWith('\r\n')).toBe(true);
  });
});
