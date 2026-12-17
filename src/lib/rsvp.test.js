import { describe, expect, it } from 'vitest';
import { rsvpDeadlineDay, rsvpDeadlineLabel, rsvpErrorText, rsvpInvitations, rsvpSummary } from './rsvp';

const yes = (n) => ({ rsvpStatus: 'attending', rsvpPartySize: n });

describe('rsvpSummary', () => {
  it('counts replies and heads per group', () => {
    const { total, groups } = rsvpSummary([
      { id: '1', guestId: 'a', group: '男家親戚', headCount: 2, ...yes(2) },
      { id: '2', guestId: 'b', group: '男家親戚', rsvpStatus: 'declined', rsvpPartySize: 0 },
      { id: '3', guestId: 'c', group: '同事' },
    ]);
    expect(total).toEqual({ invitations: 3, replied: 2, pending: 1, declined: 1, heads: 2 });
    expect(groups).toEqual([
      { group: '男家親戚', invitations: 2, replied: 2, pending: 0, declined: 1, heads: 2 },
      { group: '同事', invitations: 1, replied: 0, pending: 1, declined: 0, heads: 0 },
    ]);
  });

  it('leaves walk-ins out', () => {
    expect(rsvpSummary([{ id: 'w', guestId: 'w', source: 'walk-in' }]).total.invitations).toBe(0);
  });

  const parent = { id: 'p', guestId: 'p', householdId: 'p', isHouseholdParent: true, headCount: 3 };
  const kid = (id, extra) => ({ id, guestId: id, householdId: 'p', ...extra });

  it('does not count a family twice when a member also replies', () => {
    const { total } = rsvpSummary([{ ...parent, ...yes(3) }, kid('k1', yes(1)), kid('k2')]);
    expect(total).toMatchObject({ invitations: 1, replied: 1, heads: 3 });
  });

  it('uses the members when the parent has not replied', () => {
    expect(rsvpInvitations([parent, kid('k1', yes(1)), kid('k2')])[0]).toMatchObject({ status: 'pending', heads: 1 });
    expect(rsvpInvitations([parent, kid('k1', yes(1)), kid('k2', { rsvpStatus: 'declined' })])[0])
      .toMatchObject({ status: 'attending', heads: 1 });
  });
});

describe('deadline and errors', () => {
  it('shows the Hong Kong day for every stored shape', () => {
    const ms = Date.parse('2027-01-31T15:59:59.999Z');
    expect(rsvpDeadlineDay(ms)).toBe('2027-01-31');
    expect(rsvpDeadlineDay({ toMillis: () => ms })).toBe('2027-01-31');
    expect(rsvpDeadlineLabel(ms)).toBe('2027年1月31日');
    expect(rsvpDeadlineDay(null)).toBe('');
  });
  it('tells a passed deadline from a network timeout', () => {
    expect(rsvpErrorText({ code: 'functions/deadline-exceeded', message: 'RSVP deadline passed' })).toMatch(/期限已過/);
    expect(rsvpErrorText({ code: 'functions/deadline-exceeded', message: 'deadline-exceeded' })).toMatch(/網絡/);
  });
});
