import { describe, expect, it } from 'vitest';
import {
  addMonths, DAY_MS, parseDay, paidSegments, portfolioLimitError, reminderDue, resolvePlan, trialEnd,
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

  it('gives 90 days from the claim, or from launch for earlier merchants', () => {
    const launch = day('2027-01-01');
    expect(trialEnd(day('2026-06-01'), launch)).toBe(launch + 90 * DAY_MS);
    expect(trialEnd(day('2027-02-01'), launch)).toBe(day('2027-02-01') + 90 * DAY_MS);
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
