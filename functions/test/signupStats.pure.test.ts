import { describe, expect, it } from 'vitest';
import { countSignups, signups, type Account } from '../src/signupStats.pure';

const now = Date.parse('2027-01-03T00:00:00Z');
const ago = (hours: number) => now - hours * 36e5;
const account = (uid: string, hours: number, anonymous = false): Account => ({ uid, email: anonymous ? null : `${uid}@example.com`, name: null, createdAt: ago(hours), anonymous });

describe('sign-up numbers', () => {
  const rows = signups(
    [account('today', 2), account('week', 100), account('lastweek', 200), account('old', 2000), account('guest', 1, true), account('shop', 3000)],
    [{ uid: 'shop', name: '示範花店', status: 'pending', joinedAt: ago(5) }, { uid: 'never-signed-in', name: 'x', status: null, joinedAt: ago(1) }],
  );
  it('counts each period and the one before it', () => {
    expect(countSignups(rows, 'couple', now)).toEqual({ total: 4, day: { now: 1, before: 0 }, week: { now: 2, before: 1 }, month: { now: 3, before: 0 } });
  });
  it('counts a vendor once, from the day they applied', () => {
    expect(countSignups(rows, 'vendor', now)).toMatchObject({ total: 1, day: { now: 1 } });
  });
  it('leaves guests out and lists newest first', () => {
    expect(rows.map((r) => r.uid)).toEqual(['today', 'shop', 'week', 'lastweek', 'old']);
  });
});
