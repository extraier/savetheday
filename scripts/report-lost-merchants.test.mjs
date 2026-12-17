import { describe, expect, it } from 'vitest';
import { FIX_LIVE_AT, findCandidates, refusalReason, toCsv } from './report-lost-merchants.mjs';

const OLD = FIX_LIVE_AT - 86_400_000;
const e = (id, over = {}) => ({ id, title: id, createdAt: OLD, updatedAt: OLD + 60_000, ...over });

describe('lost merchant report', () => {
  it('only runs read-only, against production, outside CI', () => {
    const ok = ['--project', 'savetheday-2377a', '--read-only'];
    expect(refusalReason(ok, {})).toBeNull();
    expect(refusalReason(ok, { CI: 'true' })).toBeTruthy();
    expect(refusalReason(ok.slice(0, 2), {})).toBeTruthy();
    expect(refusalReason(['--read-only'], {})).toBeTruthy();
  });
  it('lists entries edited before the fix when the project uses merchants', () => {
    const rows = [
      e('has', { assignedVendorName: 'Studio' }),
      e('edited'),
      e('untouched', { updatedAt: OLD + 10 }),
      e('edited-after-fix', { updatedAt: FIX_LIVE_AT + 1 }),
      e('no-created', { createdAt: undefined }),
    ];
    expect(findCandidates(rows).map((c) => [c.entry.id, c.level])).toEqual([['edited', 'possible']]);
    expect(findCandidates([e('edited')])).toEqual([]);
  });
  it('ranks an entry a merchant commented on first', () => {
    const got = findCandidates([e('a'), e('b')], new Map([['b', ['Studio']]]));
    expect(got.map((c) => [c.entry.id, c.level])).toEqual([['b', 'strong'], ['a', 'possible']]);
  });
  it('escapes cells a spreadsheet would run', () => {
    const entries = [e('x', { title: '=HYPERLINK("a")' })];
    const csv = toCsv([{ name: 'n', date: '', entries, candidates: [{ entry: entries[0], level: 'possible', merchants: [] }] }]);
    expect(csv).toContain(`"'=HYPERLINK(""a"")"`);
  });
});
