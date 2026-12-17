import { describe, it, expect } from 'vitest';
import { isDuplicateOf, parseClock, parseRundownTable, parseTimeCell } from './rundownImport';
import { buildTemplate, TEMPLATE_SECTIONS } from './rundownTemplate';
import { RUNDOWN_GROUP_LABELS, findWarnings } from './rundownPure';

describe('time parsing', () => {
  it.each([
    ['16:30', '16:30'], ['4:30 PM', '16:30'], ['下午4:30', '16:30'], ['1630', '16:30'],
    ['9am', '09:00'], ['12:15 AM', '00:15'], ['16：30', '16:30'], ['16:30:00', '16:30'],
    ['25:00', null], ['兄弟', null], ['9', null],
  ])('%s → %s', (input, want) => expect(parseClock(input)).toBe(want));
  it('reads ranges', () => {
    expect(parseTimeCell('17:30 – 18:00')).toEqual({ start: '17:30', end: '18:00' });
    expect(parseTimeCell('17:30至18:00')).toEqual({ start: '17:30', end: '18:00' });
  });
});

describe('parseRundownTable', () => {
  it('reads headerless rows as time, title, assignee, notes', () => {
    const { drafts, errors } = parseRundownTable('17:30-18:00\t證婚儀式\tMC、新人\t帶戒指\n18:00\t迎賓\t兄弟');
    expect(errors).toEqual([]);
    expect(drafts[0]).toMatchObject({ startTime: '17:30', durationMin: 30, title: '證婚儀式', notes: '帶戒指' });
    expect(drafts[0].assignedHelpers.map((h) => h.name)).toEqual(['MC', '新人']);
  });
  it('turns role columns into per-person tasks on one entry', () => {
    const { drafts } = parseRundownTable(
      '時間\t流程\t新人\t姊妹\t音樂\n17:30\t證婚\t宣讀誓詞\t遞戒指\tA Thousand Years',
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0].cue).toBe('A Thousand Years');
    expect(drafts[0].assignedHelpers.map((h) => [h.name, h.task])).toEqual([
      ['新人', '宣讀誓詞'], ['姊妹', '遞戒指'],
    ]);
  });
  it('makes one entry per role when there is no title column', () => {
    const { drafts } = parseRundownTable('時間,新人,兄弟\n18:00,影相,帶位\n');
    expect(drafts.map((d) => [d.title, d.assignedHelpers[0].name])).toEqual([
      ['影相', '新人'], ['帶位', '兄弟'],
    ]);
  });
  it('carries merged time cells down, handles quoted newlines, reports bad rows', () => {
    const { drafts, errors, estimatedEnds } = parseRundownTable(
      '時間,流程,備註\n18:00,迎賓,"a\nb, c"\n,簽到,\n中午,午膳,\n18:20,入席,\n',
    );
    expect(drafts.map((d) => [d.startTime, d.durationMin, d.title])).toEqual([
      ['18:00', 20, '迎賓'], ['18:00', 20, '簽到'], ['18:20', 30, '入席'],
    ]);
    expect(drafts[0].notes).toBe('a\nb, c');
    expect(errors).toHaveLength(1);
    expect(estimatedEnds).toBe(3);
  });
  it('reads side-by-side tables apart, with sections, floating times and per-task assignees', () => {
    const { drafts, errors, ignoredColumns } = parseRundownTable(
      [
        '早上,,,,,晚上,,,,,,',
        '時間,流程,備註,負責人,,時間,流程,新人,兄弟,負責人,姊妹,負責人,備註,,流程項目',
        '男家,,,,,下午 4:00,到場,安頓物資,放好物品,,放好物品,,,,化妝',
        '上午 5:45,新郎更衣,,新郎,,,,,取西餅,,,,早啲到',
        '女家,,,,,下午 8:00,呼籲入席,,請埋位,MC,請埋位,MC,',
        '上午 5:00,新娘更衣,,新娘/MUA,,隨時,敬茶,敬茶,,,遞茶,,',
        '上午 6:15,化妝,,MUA,,下午 11:00,,,找尾數,,,,',
        '上午 7:00,出門,,,,,,,,,,,',
        '上午 8:00,午膳,,,,,,,,,,,',
      ].join('\n'),
    );
    expect(errors).toEqual([]);
    expect(ignoredColumns).toEqual(['流程項目']);
    expect(drafts.map((d) => [d.startTime, d.title, d.location])).toEqual([
      ['05:45', '新郎更衣', '男家'],
      ['05:00', '新娘更衣', '女家'],
      ['06:15', '化妝', '女家'],
      ['07:00', '出門', '女家'],
      ['08:00', '午膳', ''],
      ['16:00', '到場', ''],
      ['20:00', '呼籲入席', ''],
      ['20:00', '敬茶', ''],
      ['23:00', '找尾數', ''],
    ]);
    // 05:00 runs to its own section's 06:15, not to 05:45 at the other home.
    expect(drafts[1].durationMin).toBe(60);
    expect(drafts[5]).toMatchObject({ notes: '早啲到' });
    expect(drafts[5].assignedHelpers.map((h) => [h.name, h.task])).toEqual([
      ['新人', '安頓物資'], ['兄弟', '放好物品\n取西餅'], ['姊妹', '放好物品'],
    ]);
    expect(drafts[6].assignedHelpers.map((h) => [h.name, h.task])).toEqual([['MC', '請埋位']]);
    expect(drafts[7].notes).toBe('時間：隨時');
  });
  it('reads a blank-headed main column and keeps bullet lines as notes', () => {
    const { drafts } = parseRundownTable(
      '地點\t時間\t\t備註\n女家\t05:30 – 07:30\t化妝\t\n\t\t– 新娘及姊妹\t\n\t07:30\t兄弟到達\t',
    );
    expect(drafts.map((d) => [d.startTime, d.durationMin, d.title, d.notes])).toEqual([
      ['05:30', 120, '化妝', '– 新娘及姊妹'],
      ['07:30', 30, '兄弟到達', ''],
    ]);
  });
  it('spots rows already present', () => {
    expect(isDuplicateOf({ startTime: '18:00', title: '迎賓' }, [{ id: 'a', startTime: '18:00', title: '迎賓 ' }])).toBe(true);
  });
});

describe('template', () => {
  it('is complete, per role, and raises no warnings of its own', () => {
    const rows = buildTemplate(TEMPLATE_SECTIONS.map((s) => s.id)).map((d, i) => ({ id: `t${i}`, ...d }));
    expect(rows).toHaveLength(TEMPLATE_SECTIONS.reduce((n, s) => n + s.count, 0));
    rows.forEach((r) => {
      expect(r.assignedHelpers.length).toBeGreaterThan(0);
      expect(RUNDOWN_GROUP_LABELS[r.group]).toBeTruthy();
      expect(findWarnings(r, rows)).toEqual([]);
    });
  });
});
