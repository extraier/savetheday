import { describe, expect, it } from 'vitest';
import { REMINDER_GAP_MS, isServiceFailure, mailUnits, serviceErrorCode, planMailing, type MailGuest } from '../src/guestMailing.pure';
import { shareLinkExpiry } from '../src/shareTokenPure';

const NOW = Date.parse('2027-01-01T00:00:00Z');
const g = (id: string, extra: Partial<MailGuest> = {}): MailGuest =>
  ({ docId: id, guestId: id.toUpperCase(), name: id, email: `${id}@example.com`, ...extra });
const plan = (kind: 'invitation' | 'reminder', guests: MailGuest[], opened: string[] = []) => {
  const p = planMailing(kind, guests, new Set(opened), NOW);
  return { to: p.recipients.map((u) => u.contact.docId), skipped: p.skipped };
};

describe('who gets an invitation', () => {
  it('takes unsent and failed guests, never sent, opened or uncertain ones', () => {
    const r = plan('invitation', [
      g('new'), g('failed', { inviteStatus: 'failed' }), g('sent', { inviteStatus: 'sent' }),
      g('stuck', { inviteStatus: 'sending' }), g('unsure', { inviteStatus: 'unknown' }),
      g('opened', { linkOpenedAt: 1 }), g('older'), g('none', { email: '' }), g('walkin', { source: 'walk-in' }),
    ], ['OLDER']);
    expect(r.to).toEqual(['new', 'failed']);
    expect(r.skipped).toMatchObject({ already: 3, uncertain: 2, noEmail: 1 });
  });
  it('sends one email per family, or to members when the parent has no address', () => {
    const parent = g('p', { isHouseholdParent: true, householdId: 'P' });
    const kids = [g('k1', { householdId: 'P' }), g('k2', { householdId: 'P', email: '' })];
    expect(mailUnits([parent, ...kids]).map((u) => [u.contact.docId, u.members.length])).toEqual([['p', 2]]);
    expect(mailUnits([{ ...parent, email: '' }, ...kids]).map((u) => u.contact.docId)).toEqual(['k1']);
  });
});

describe('who gets a reminder', () => {
  const sent = { inviteStatus: 'sent' as const };
  it('takes only invited guests who have not replied', () => {
    const r = plan('reminder', [
      g('waiting', sent), g('yes', { ...sent, rsvpStatus: 'attending' }), g('no', { ...sent, rsvpStatus: 'declined' }),
      g('never'), g('whatsapp', { whatsappOpenedAt: 1 }),
      g('recent', { ...sent, reminderStatus: 'sent', reminderAtMs: NOW - 1000 }),
      g('earlier', { ...sent, reminderStatus: 'sent', reminderAtMs: NOW - REMINDER_GAP_MS }),
      g('bounced', { ...sent, reminderStatus: 'failed', reminderAtMs: NOW - 1000 }),
    ]);
    expect(r.to).toEqual(['waiting', 'whatsapp', 'earlier', 'bounced']);
    expect(r.skipped).toMatchObject({ replied: 2, notInvited: 1, recent: 1 });
  });
  it('counts a reply from the parent for a member written to directly', () => {
    const parent = g('p', { isHouseholdParent: true, householdId: 'P', email: '', rsvpStatus: 'attending' });
    expect(plan('reminder', [parent, g('k', { ...sent, householdId: 'P' })]).to).toEqual([]);
  });
});

describe('isServiceFailure', () => {
  it('separates a refused service from a refused address', () => {
    expect([401, 403, 429, 503, undefined].map((statusCode) => isServiceFailure({ statusCode }))).toEqual(Array(5).fill(true));
    expect(isServiceFailure({ statusCode: 400 })).toBe(false);
    expect(isServiceFailure({ uncertain: true })).toBe(false);
  });
  it('tells used-up credits from a bad key', () => {
    expect(serviceErrorCode({ statusCode: 401, error: 'Maximum credits exceeded' })).toBe('401-credits');
    expect(serviceErrorCode({ statusCode: 401, error: 'The provided authorization grant is invalid' })).toBe('401');
    expect(serviceErrorCode({})).toBe('network');
  });
});

describe('shareLinkExpiry', () => {
  const days = (n: number) => n * 86_400_000;
  it('outlives the wedding, within 30 days to two years', () => {
    expect(shareLinkExpiry('2027-10-01', NOW)).toBe(Date.parse('2027-10-01T23:59:59+08:00') + days(30));
    expect(shareLinkExpiry('2026-01-01', NOW)).toBe(NOW + days(30));
    expect(shareLinkExpiry('2031-01-01', NOW)).toBe(NOW + days(730));
    expect(shareLinkExpiry(undefined, NOW)).toBe(NOW + days(30));
  });
});
