import { describe, expect, it } from 'vitest';
import { MAX_ANSWERED, alertText, buildSuggestion, hasMoved, sharedSlots, slotFields, trimSuggestions, type Suggestion } from '../src/rundownShare.pure';

const current = slotFields({ title: '敬茶', startTime: '10:30', durationMin: 30, location: '女家' });
const ok = (input: unknown, now = current as typeof current | null) => {
  const r = buildSuggestion(input, now);
  if ('error' in r) throw new Error(r.error);
  return r.draft;
};

describe('rundown share', () => {
  it('shows display fields only, notes only when allowed', () => {
    const doc = { id: 'a', title: '敬茶', startTime: '10:30', durationMin: 30, notes: '私人', assignedHelpers: [{ name: '阿明' }], eventName: 'x' };
    const [slot] = sharedSlots([doc], false);
    expect(Object.keys(slot).sort()).toEqual(['cue', 'durationMin', 'id', 'location', 'startTime', 'title']);
    expect(sharedSlots([doc], true)[0]).toMatchObject({ notes: '私人' });
    expect(sharedSlots([{ id: 'b', title: '二', startTime: '12:00' }, { id: 'a', title: '一', startTime: '09:00' }], false).map((s) => s.id)).toEqual(['a', 'b']);
  });

  it('keeps only real differences and ignores unknown fields', () => {
    const d = ok({ from: ' 攝影師 ', entryId: 'a', change: { startTime: '11:00', location: '女家', assignedVendorUid: 'me', notes: 'x' } });
    expect(d).toMatchObject({ from: '攝影師', change: { startTime: '11:00' }, before: { startTime: '10:30' } });
    expect(alertText(d)).toBe('提議改「敬茶」嘅時間');
  });

  it('refuses unusable suggestions', () => {
    expect(buildSuggestion({ entryId: 'a', change: { startTime: '11:00' } }, current)).toEqual({ error: 'name' });
    expect(buildSuggestion({ from: 'a', entryId: 'a', change: { startTime: '25:00' } }, current)).toEqual({ error: 'time' });
    expect(buildSuggestion({ from: 'a', entryId: 'a', change: { durationMin: -5 } }, current)).toEqual({ error: 'time' });
    expect(buildSuggestion({ from: 'a', entryId: 'a', change: {} }, current)).toEqual({ error: 'empty' });
    expect(buildSuggestion({ from: 'a', entryId: 'a', change: { startTime: '11:00' } }, null)).toEqual({ error: 'gone' });
    expect(buildSuggestion({ from: 'a', change: { title: '補妝' } }, null)).toEqual({ error: 'empty' });
  });

  it('accepts a note alone and a new item', () => {
    expect(ok({ from: 'a', entryId: 'a', note: '早啲到' })).toMatchObject({ change: {}, note: '早啲到' });
    expect(ok({ from: 'a', change: { title: '戶外影相', startTime: '16:00' } }, null)).toMatchObject({ entryId: null, change: { durationMin: 30 } });
  });

  it('notices when the couple changed the same field meanwhile', () => {
    const s = { change: { startTime: '11:00' }, before: { startTime: '10:30' } } as unknown as Suggestion;
    expect(hasMoved(s, current)).toBe(false);
    expect(hasMoved(s, { ...current, location: '男家' })).toBe(false);
    expect(hasMoved(s, { ...current, startTime: '10:45' })).toBe(true);
  });

  it('never drops a waiting suggestion', () => {
    const list = Array.from({ length: MAX_ANSWERED + 5 }, (_, i) => ({ id: `d${i}`, status: 'declined', at: i })) as Suggestion[];
    const out = trimSuggestions([{ id: 'p', status: 'pending', at: 0 } as Suggestion, ...list]);
    expect(out).toHaveLength(MAX_ANSWERED + 1);
    expect(out.map((s) => s.id)).toContain('p');
    expect(out.map((s) => s.id)).not.toContain('d0');
  });
});
