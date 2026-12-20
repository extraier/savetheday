import { describe, it, expect } from 'vitest';
import {
  helperNoTasksHint,
  canonicalLocation,
  checkTimeDraft,
  collectNameOnlyPeople,
  entryPeopleKeys,
  findMergeOffers,
  findWarnings,
  inferGroup,
  resolveTypedName,
  timeDraftFrom,
  withEndTime,
  withStartTime,
} from './rundownPure';

const who = (name: string, uid = '', id = `x-${name}`) => ({ id, name, uid });

describe('time draft', () => {
  it('keeps a user-set end when the start changes', () => {
    let t = withEndTime(timeDraftFrom('16:30', 30, false), '17:00');
    t = withStartTime(t, '16:45');
    expect(t.endTime).toBe('17:00');
    expect(checkTimeDraft(t)).toEqual({ ok: true, durationMin: 15 });
  });
  it('keeps the saved end when editing, through half-typed values', () => {
    let t = timeDraftFrom('16:30', 30, true);
    for (const s of ['', '01:30', '16:30', '16:04', '16:45']) t = withStartTime(t, s);
    expect(t.endTime).toBe('17:00');
  });
  it('an untouched end keeps the full duration, never a mid-typing gap', () => {
    let t = timeDraftFrom('12:00', 30, false);
    for (const s of ['01:00', '', '16:00', '16:03', '16:30']) t = withStartTime(t, s);
    expect(t.endTime).toBe('17:00');
  });
  it('blocks end at or before start unless midnight is confirmed', () => {
    let t = withEndTime(timeDraftFrom('23:00', 30, false), '01:00');
    expect(checkTimeDraft(t)).toMatchObject({ ok: false, reason: 'end-before-start' });
    t = { ...t, crossesMidnight: true };
    expect(checkTimeDraft(t)).toEqual({ ok: true, durationMin: 120 });
    expect(checkTimeDraft(withEndTime(t, '23:00'))).toMatchObject({ ok: false, reason: 'same' });
  });
  it('drops the midnight override once the end is after the start again', () => {
    const t = timeDraftFrom('23:45', 30, true);
    expect(t.crossesMidnight).toBe(true);
    expect(withEndTime(t, '23:55').crossesMidnight).toBe(false);
  });
});

describe('findWarnings', () => {
  const saved = [
    { id: 'a', startTime: '18:00', durationMin: 60, title: '迎賓', assignedHelpers: [who('兄弟')] },
  ];
  it('flags an entry over 4 hours but not one of exactly 4', () => {
    const e = { id: '', startTime: '09:15', title: 'x' };
    expect(findWarnings({ ...e, durationMin: 735 }).map((w) => w.kind)).toEqual(['long']);
    expect(findWarnings({ ...e, durationMin: 240 })).toEqual([]);
  });
  it('lets different roles share a time', () => {
    const e = { id: '', startTime: '18:00', durationMin: 60, title: '簽到', assignedHelpers: [who('姊妹')] };
    expect(findWarnings(e, saved)).toEqual([]);
  });
  it('flags the same assignee overlapping, but not back to back', () => {
    const e = { id: '', startTime: '18:30', durationMin: 30, title: '簽到', assignedHelpers: [who('兄弟', '', 'other')] };
    expect(findWarnings(e, saved).map((w) => w.kind)).toEqual(['overlap']);
    expect(findWarnings({ ...e, startTime: '19:00' }, saved)).toEqual([]);
  });
  it('flags the same title at the same time', () => {
    const e = { id: '', startTime: '18:00', durationMin: 60, title: ' 迎賓 ' };
    expect(findWarnings(e, saved).map((w) => w.kind)).toEqual(['duplicate']);
  });
  it('does not repeat overlap warnings when only the notes changed', () => {
    const b = { ...saved[0], id: 'b', title: '影相' };
    expect(findWarnings({ ...b, notes: 'new' }, [...saved, b], b)).toEqual([]);
  });
});

describe('people', () => {
  const carmen = { id: 'h1', displayName: 'Carmen', email: 'b@example.com', status: 'invited' };
  const owners = { boyName: '志明', girlName: '春嬌' };
  it('offers default roles and every name used before, once', () => {
    const names = collectNameOnlyPeople(
      [{ assignedHelpers: [who('表姊 KC'), who('mc')] }, { assignedHelpers: [who('表姊  KC', '', 'y')] }],
      [carmen],
      owners,
    ).map((p) => p.name);
    expect(names.filter((n) => n === '表姊 KC')).toHaveLength(1);
    expect(names.filter((n) => n.toLowerCase() === 'mc')).toEqual(['MC']);
    expect(names).toContain('新人');
  });
  it('keeps the couple selectable before their names are set', () => {
    const names = collectNameOnlyPeople([], [], { boyName: '', girlName: '' }).map((p) => p.name);
    expect(names).toEqual(expect.arrayContaining(['新郎', '新娘']));
  });
  it('a typed name picks the existing person', () => {
    expect(resolveTypedName(' carmen ', [carmen], owners).id).toBe('h1');
    expect(resolveTypedName('春嬌', [carmen], owners).id).toBe('owner-girl');
    expect(resolveTypedName('MC', [carmen], owners).uid).toBe('');
    expect(resolveTypedName('新郎', [carmen], owners).id).toBe('owner-boy');
    expect(resolveTypedName('新郎', [carmen]).id).toBe('name-新郎');
  });
  it('never guesses between two helpers with the same name', () => {
    const two = [carmen, { ...carmen, id: 'h2', email: 'b2@example.com' }];
    expect(resolveTypedName('Carmen', two).id).toBe('name-carmen');
  });
  it('merges free-typed copies, keeps tasks, and then stops offering', () => {
    const entries = [
      { id: 'a', assignedHelpers: [{ ...who('Carmen'), task: '斟茶' }, who('MC')] },
      { id: 'b', assignedHelpers: [who('MC')] },
    ];
    const [offer, ...rest] = findMergeOffers(entries, [carmen], owners);
    expect(rest).toEqual([]);
    expect(offer.updates).toEqual([
      { id: 'a', assignedHelpers: [{ id: 'h1', name: 'Carmen', uid: '', task: '斟茶' }, who('MC')] },
    ]);
    expect(findMergeOffers([{ ...entries[0], ...offer.updates[0] }], [carmen], owners)).toEqual([]);
  });
  it('finds a known role in a title prefix only', () => {
    const known = new Set(['兄弟', '姊妹']);
    expect([...entryPeopleKeys({ id: '1', title: '（兄弟、姊妹）執場' }, known)]).toEqual(['兄弟', '姊妹']);
    expect([...entryPeopleKeys({ id: '1', title: '（可選）執場' }, known)]).toEqual([]);
  });
});

describe('suggestions', () => {
  it('infers the category from title, then neighbour, then time', () => {
    expect(inferGroup('11:00', '入女家奉茶及拍照')).toBe('ceremony');
    expect(inferGroup('12:30', '於男家午膳')).toBe('prep');
    expect(inferGroup('20:00')).toBe('banquet');
    expect(inferGroup('07:00')).toBe('prep');
    expect(inferGroup('18:45', '', [{ id: 'a', startTime: '18:15', group: 'reception' }])).toBe('reception');
  });
  it('reuses the existing spelling of a location', () => {
    expect(canonicalLocation(' hotel  ICON ', [{ id: 'a', location: 'Hotel Icon' }])).toBe('Hotel Icon');
    expect(canonicalLocation(' 酒樓 ', [])).toBe('酒樓');
  });
});

describe('helperNoTasksHint', () => {
  it('warns only when the helper lacks the task permission', () => {
    expect(helperNoTasksHint({ perms: { canScan: true } })).toContain('睇唔到');
    expect(helperNoTasksHint({ perms: { canViewChecklist: true } })).toBe('');
    expect(helperNoTasksHint({})).toBe('');
  });
});
