import { describe, expect, it } from 'vitest';
import {
  addMonths, DAY_MS, nextFreeQuote, parseDay, paidSegments, portfolioLimitError, reminderDue, resolvePlan,
  trialEnd, trialEnquiries, trialStart,
  type Payment,
} from '../src/vendorPlan.pure';

const day = (s: string) => parseDay(s) as number;
let n = 0;
const pay = (tier: 'pro' | 'premium', months: number, on: string, extra: Partial<Payment> = {}): Payment => ({
  id: `p${(n += 1)}`, tier, months, amount: 1, receivedAt: day(on), recordedAt: day(on) + n, recordedBy: 'a', ...extra,
});

describe('merchant plan dates', () => {
  it('adds calendar months in Hong Kong time', () => {
    expect(addMonths(day('2027-01-31'), 1)).toBe(day('2027-02-28'));
    expect(addMonths(day('2027-03-01'), 12)).toBe(day('2028-03-01'));
    expect(parseDay('2027-02-30')).toBeNull();
  });

  it('counts the trial from the claim, or from launch for earlier merchants', () => {
    const launch = day('2027-01-01');
    expect(trialStart(day('2026-06-01'), launch)).toBe(launch);
    expect(trialStart(day('2027-02-01'), launch)).toBe(day('2027-02-01'));
  });

  it('ends the trial after 90 days and three enquiries, with two weeks of notice', () => {
    const start = day('2027-01-01');
    const on = (...days: number[]) => days.map((d) => start + d * DAY_MS);
    expect(trialEnd(start, [])).toBeNull();
    expect(trialEnd(start, on(1, 2))).toBeNull();
    expect(trialEnd(start, on(1, 2, 3))).toBe(start + 90 * DAY_MS);
    expect(trialEnd(start, on(1, 2, 80))).toBe(start + 94 * DAY_MS);
    expect(trialEnd(start, on(1, 2, 200))).toBe(start + 214 * DAY_MS);
  });

  it('keeps enquiries already counted, and ignores those before the trial', () => {
    expect(trialEnquiries([20], [30, 5, 20], 10)).toEqual([20, 30]);
    expect(trialEnquiries([20, 30], [], 10)).toEqual([20, 30]);
    expect(trialEnquiries([], [50, 40, 30, 20], 10)).toEqual([20, 30, 40]);
  });

  it('keeps Pro on an open trial, and holds a Pro payment until it ends', () => {
    const now = day('2028-01-01');
    const open = { tier: 'pro', status: 'trial', until: null, coveredUntil: null, trialEndsAt: null };
    expect(resolvePlan([], null, now)).toEqual(open);
    const early = [pay('pro', 1, '2027-03-10')];
    expect(resolvePlan(early, null, now)).toEqual(open);
    expect(resolvePlan(early, day('2028-02-01'), now)).toMatchObject({ status: 'trial', coveredUntil: day('2028-03-01') });
    expect(resolvePlan([pay('premium', 1, '2028-01-01')], null, now)).toMatchObject({
      tier: 'premium', status: 'paid', until: day('2028-02-01'), coveredUntil: null,
    });
    expect(reminderDue(resolvePlan([], null, now), undefined, now)).toBe(false);
  });

  it('allows three 基本版 quotes a month, by the Hong Kong calendar', () => {
    const now = Date.parse('2027-01-31T15:59:00Z'); // 23:59 in Hong Kong
    expect(nextFreeQuote(undefined, now)).toEqual({ month: '2027-01', count: 1 });
    expect(nextFreeQuote({ month: '2027-01', count: 2 }, now)).toEqual({ month: '2027-01', count: 3 });
    expect(nextFreeQuote({ month: '2027-01', count: 3 }, now)).toBeNull();
    expect(nextFreeQuote({ month: '2027-01', count: 3 }, now + 60_000)).toEqual({ month: '2027-02', count: 1 });
  });

  const end = day('2027-04-01');
  it('goes from trial to free, or on to Pro with no gap', () => {
    expect(resolvePlan([], end, end - 1)).toMatchObject({ tier: 'pro', status: 'trial', until: end, coveredUntil: end });
    expect(resolvePlan([], end, end)).toMatchObject({ tier: 'free', status: 'free', coveredUntil: null });
    const paid = [pay('pro', 1, '2027-03-10')];
    expect(resolvePlan(paid, end, day('2027-03-11'))).toMatchObject({ status: 'trial', coveredUntil: day('2027-05-01') });
    expect(resolvePlan(paid, end, day('2027-04-02'))).toMatchObject({ tier: 'pro', status: 'paid', until: day('2027-05-01') });
  });

  it('extends from the old end date when renewing early, and from the payment when late', () => {
    expect(resolvePlan([pay('pro', 1, '2027-04-01'), pay('pro', 12, '2027-04-20')], end, day('2027-04-21')).until).toBe(day('2028-05-01'));
    expect(resolvePlan([pay('pro', 1, '2027-06-10')], end, day('2027-06-11')).until).toBe(day('2027-07-10'));
  });

  it('starts Premium at once and keeps the unused Pro days for afterwards', () => {
    const list = [pay('pro', 2, '2027-04-01'), pay('premium', 1, '2027-04-11')];
    expect(paidSegments(list, end).map((s) => [s.tier, s.from, s.until])).toEqual([
      ['pro', end, day('2027-04-11')],
      ['premium', day('2027-04-11'), day('2027-05-11')],
      ['pro', day('2027-05-11'), day('2027-05-11') + (day('2027-06-01') - day('2027-04-11'))],
    ]);
    expect(resolvePlan(list, end, day('2027-04-12'))).toMatchObject({ tier: 'premium', until: day('2027-05-11') });
  });

  it('falls back to the rest of the trial after a short Premium, and Pro waits its turn', () => {
    const list = [pay('premium', 1, '2027-02-01'), pay('pro', 1, '2027-02-02')];
    expect(resolvePlan(list, end, day('2027-02-05'))).toMatchObject({ tier: 'premium', until: day('2027-03-01'), coveredUntil: day('2027-05-01') });
    expect(resolvePlan(list, end, day('2027-03-05'))).toMatchObject({ tier: 'pro', status: 'trial' });
    expect(resolvePlan([pay('premium', 1, '2027-02-10')], end, day('2027-02-01')).until).toBe(day('2027-02-10'));
  });

  it('ignores a voided payment', () => {
    expect(resolvePlan([pay('premium', 12, '2027-04-01', { voided: true })], end, end).tier).toBe('free');
  });

  it('reminds once per end date, only in the last 14 days', () => {
    const view = (now: number) => resolvePlan([], end, now);
    expect(reminderDue(view(end - 15 * DAY_MS), undefined, end - 15 * DAY_MS)).toBe(false);
    expect(reminderDue(view(end - 14 * DAY_MS), undefined, end - 14 * DAY_MS)).toBe(true);
    expect(reminderDue(view(end - DAY_MS), end, end - DAY_MS)).toBe(false);
    expect(reminderDue(view(end), undefined, end)).toBe(false);
  });

  it('limits new portfolio items on 基本版 but never blocks trimming', () => {
    expect(portfolioLimitError('free', 5, 6)).toContain('5');
    expect(portfolioLimitError('free', 12, 11)).toBeNull();
    expect(portfolioLimitError('free', 4, 5)).toBeNull();
    expect(portfolioLimitError('pro', 24, 25)).toBeNull();
    expect(portfolioLimitError(undefined, 24, 25)).toBeNull();
    expect(portfolioLimitError('premium', 100, 101)).toContain('100');
  });
});
