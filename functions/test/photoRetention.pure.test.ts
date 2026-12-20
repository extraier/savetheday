import { describe, expect, it } from 'vitest';
import {
  addMonthsHkt,
  daysLeft,
  hktDateLabel,
  parseWeddingDateMs,
  planRetention,
  retentionEmail,
} from '../src/photoRetention.pure';

const DAY = 24 * 60 * 60 * 1000;
const wedding = '2024-03-10';
const weddingMs = parseWeddingDateMs(wedding)!;
const due24 = addMonthsHkt(weddingMs, 24);

describe('dates', () => {
  it('parses wedding dates as HKT midnight and rejects junk', () => {
    expect(hktDateLabel(weddingMs)).toBe('2024-03-10');
    expect(new Date(weddingMs).toISOString()).toBe('2024-03-09T16:00:00.000Z');
    expect(parseWeddingDateMs('2024-02-30')).toBeNull();
    expect(parseWeddingDateMs('soon')).toBeNull();
    expect(parseWeddingDateMs(undefined)).toBeNull();
  });
  it('adds calendar months and clamps to month end', () => {
    expect(hktDateLabel(due24)).toBe('2026-03-10');
    expect(hktDateLabel(addMonthsHkt(parseWeddingDateMs('2024-01-31')!, 1))).toBe('2024-02-29');
  });
  it('counts days left without going negative', () => {
    expect(daysLeft(due24, due24 - 30 * DAY)).toBe(30);
    expect(daysLeft(due24, due24 + DAY)).toBe(0);
  });
});

describe('planRetention', () => {
  const plan = (now: number, state = {}, lifetime = false, weddingDate: unknown = wedding) =>
    planRetention({ weddingDate, lifetime, state, now });

  it('keeps photos until 30 days before the 24-month mark', () => {
    const p = plan(due24 - 31 * DAY);
    expect(p.status).toBe('kept');
    expect(p.action).toBe('none');
    expect(p.canExtend).toBe(true);
  });

  it('sends the first notice 30 days before', () => {
    expect(plan(due24 - 30 * DAY).action).toBe('send-first-notice');
  });

  it('sends the second notice 7 days before, then deletes on the date', () => {
    const first = due24 - 30 * DAY;
    expect(plan(due24 - 8 * DAY, { firstNoticeAt: first }).action).toBe('none');
    expect(plan(due24 - 7 * DAY, { firstNoticeAt: first }).action).toBe('send-second-notice');
    const second = due24 - 7 * DAY;
    expect(plan(due24 - 1, { firstNoticeAt: first, secondNoticeAt: second }).action).toBe('none');
    const p = plan(due24, { firstNoticeAt: first, secondNoticeAt: second });
    expect(p.action).toBe('delete');
    expect(p.status).toBe('due');
  });

  it('never deletes without both notices, even long after the date', () => {
    const late = due24 + 400 * DAY;
    expect(plan(late).action).toBe('send-first-notice');
    // First notice sent late: deletion waits 30 days from it, second notice 7 days before that.
    const p1 = plan(late + DAY, { firstNoticeAt: late });
    expect(p1.effectiveDeleteMs).toBe(late + 30 * DAY);
    expect(p1.action).toBe('none');
    expect(plan(late + 23 * DAY, { firstNoticeAt: late }).action).toBe('send-second-notice');
    // Second notice sent late too: still 7 more days.
    const second = late + 29 * DAY;
    const p2 = plan(late + 30 * DAY, { firstNoticeAt: late, secondNoticeAt: second });
    expect(p2.action).toBe('none');
    expect(plan(second + 7 * DAY, { firstNoticeAt: late, secondNoticeAt: second }).action).toBe('delete');
  });

  it('one free extension adds 12 months and cannot be repeated', () => {
    const p = plan(due24, { extendedAt: due24 - 40 * DAY });
    expect(hktDateLabel(p.scheduledDeleteMs!)).toBe('2027-03-10');
    expect(p.action).toBe('none');
    expect(p.extended).toBe(true);
    expect(p.canExtend).toBe(false);
  });

  it('never touches permanent-archive weddings or ones already deleted', () => {
    expect(plan(due24 + 999 * DAY, {}, true)).toMatchObject({ status: 'exempt', action: 'none' });
    expect(plan(due24 + DAY, { deletedAt: due24 })).toMatchObject({ status: 'deleted', action: 'none' });
  });

  it('does nothing without a valid wedding date', () => {
    expect(plan(Date.now(), {}, false, '')).toMatchObject({ status: 'no-date', action: 'none' });
  });
});

describe('retentionEmail', () => {
  it('names the date and offers the extension only when available', () => {
    const now = due24 - 30 * DAY;
    const a = retentionEmail('first', { eventName: 'Test wedding', deleteMs: due24, now, canExtend: true, appUrl: 'https://savetheday.io' });
    expect(a.subject).toContain('2026-03-10');
    expect(a.text).toContain('30 日');
    expect(a.text).toContain('免費延長保存 12 個月');
    const b = retentionEmail('second', { eventName: 'Test wedding', deleteMs: due24, now: due24 - 7 * DAY, canExtend: false, appUrl: 'https://savetheday.io' });
    expect(b.subject).toContain('7 日後刪除');
    expect(b.text).not.toContain('免費延長');
  });
});
