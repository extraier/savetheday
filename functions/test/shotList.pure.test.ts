import { describe, expect, it } from 'vitest';
import { cleanShots, linkedSlots, tickShot, type Shot } from '../src/shotList.pure';

const shot = (id: string, extra: Partial<Shot> = {}): Shot => ({
  id, title: id, note: '', rundownId: '', done: false, doneAt: null, ...extra,
});

describe('shot list', () => {
  it('cleans what the couple sends and keeps ticks from the server', () => {
    const existing = [shot('a', { done: true, doneAt: 5 })];
    const out = cleanShots(
      [
        { id: 'a', title: '  交換戒指 ', done: false },
        { id: 'b', title: '切蛋糕', note: 'x'.repeat(300), rundownId: 'r1', done: true },
        { id: 'b', title: '重複' },
        { id: 'bad/id', title: '唔要' },
        { id: 'c', title: '   ' },
        { id: 'd', title: '大合照', rundownId: 'a/b' },
      ],
      existing,
    );
    expect(out.map((s) => s.id)).toEqual(['a', 'b', 'd']);
    expect(out[0]).toMatchObject({ title: '交換戒指', done: true, doneAt: 5 });
    expect(out[1]).toMatchObject({ done: false, doneAt: null, rundownId: 'r1' });
    expect(out[1].note).toHaveLength(200);
    expect(out[2].rundownId).toBe('');
    expect(cleanShots('nope')).toEqual([]);
  });

  it('ticks one item and refuses an unknown one', () => {
    const list = [shot('a'), shot('b')];
    expect(tickShot(list, 'b', true, 9)?.[1]).toMatchObject({ done: true, doneAt: 9 });
    expect(tickShot(list, 'zz', true, 9)).toBeNull();
  });

  it('shares only the rundown slots the list points at', () => {
    const slots = linkedSlots([shot('a', { rundownId: 'r2' })], [
      { id: 'r1', title: '接新娘', startTime: '09:00', notes: 'private' },
      { id: 'r2', title: '敬茶', startTime: '10:30', notes: 'private' },
    ]);
    expect(slots).toEqual([{ id: 'r2', title: '敬茶', startTime: '10:30' }]);
  });
});
