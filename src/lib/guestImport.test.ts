import { describe, expect, it } from 'vitest';
import { MAX_GUEST_ROWS, isSameGuest, parseGuestTable, splitDuplicates } from './guestImport';

const names = (text: string) => parseGuestTable(text).drafts.map((d) => d.name);

describe('parseGuestTable', () => {
  it('reads Chinese headers in any order, under a title line', () => {
    const r = parseGuestTable('我哋嘅名單\n人數\t姓名\t電郵地址\t聯絡電話\t組別\t素食\n2位\t示範甲\tA@Example.com\t+852 9123 4567\t同事\t是');
    expect(r.drafts).toEqual([
      { line: 3, name: '示範甲', phone: '+852 9123 4567', email: 'a@example.com', group: '同事', headCount: 2 },
    ]);
    expect(r.ignoredColumns).toEqual(['素食']);
  });
  it('reads English headers from CSV with quotes', () => {
    const r = parseGuestTable('Name,Phone Number,Email,Group,Party Size\n"Demo, Amy",91234567,,Friends,3');
    expect(r.drafts[0]).toMatchObject({ name: 'Demo, Amy', phone: '91234567', group: 'Friends', headCount: 3 });
  });
  it('uses the fixed order, or names only, without a header', () => {
    expect(parseGuestTable('示範甲\t91234567\ta@example.com\t同事\t2').drafts[0])
      .toMatchObject({ phone: '91234567', email: 'a@example.com', headCount: 2 });
    expect(names('示範甲\n示範乙\n')).toEqual(['示範甲', '示範乙']);
  });
  it('explains rows it cannot use and keeps the rest', () => {
    const r = parseGuestTable('姓名\t電話\t電郵\t人數\n\t91234567\t\t\n甲\t123\t\t\n乙\t\tnope\t\n丙\t\t\t0\n丁\t\t\t11\n戊\t\t\t');
    expect(r.errors.map((e) => e.line)).toEqual([2, 3, 4, 5, 6]);
    expect(r.drafts).toMatchObject([{ name: '戊', headCount: 1, group: '其他' }]);
  });
  it('handles 100 rows and stops at the limit', () => {
    const rows = (n: number) => Array.from({ length: n }, (_, i) => `示範${i}\t9${String(i).padStart(7, '0')}`).join('\n');
    expect(parseGuestTable(rows(100)).drafts).toHaveLength(100);
    const over = parseGuestTable(rows(MAX_GUEST_ROWS + 5));
    expect(over.drafts).toHaveLength(MAX_GUEST_ROWS);
    expect(over.errors).toHaveLength(1);
  });
});

describe('duplicates', () => {
  it('needs the same name and the same phone or email', () => {
    const a = { name: '示範甲', phone: '91234567', email: 'a@example.com' };
    expect(isSameGuest(a, { name: '示範甲', phone: '+852 9123-4567' })).toBe(true);
    expect(isSameGuest(a, { name: '示範甲', phone: '98765432', email: 'A@example.com' })).toBe(true);
    expect(isSameGuest(a, { name: '示範甲', phone: '98765432' })).toBe(false);
    expect(isSameGuest(a, { name: '示範乙', phone: '91234567' })).toBe(false);
  });
  it('falls back to the name when there is no contact to compare', () => {
    expect(isSameGuest({ name: '示範甲' }, { name: ' 示範甲 ', phone: '91234567' })).toBe(true);
  });
  it('finds repeats in the list and inside the file', () => {
    const { drafts } = parseGuestTable('甲\t91234567\n乙\t92222222\n乙\t92222222');
    const { fresh, duplicates } = splitDuplicates(drafts, [{ name: '甲', phone: '91234567' }]);
    expect(fresh.map((d) => d.name)).toEqual(['乙']);
    expect(duplicates.map((d) => d.line)).toEqual([1, 3]);
  });
});
