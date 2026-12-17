// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { readXlsx, rowsToTsv, serialToClock } from './xlsxRead';
import { parseRundownTable } from './rundownImport';
import { sampleXlsx } from './xlsxRead.fixture';

describe('readXlsx', () => {
  it('reads visible sheets with strings, times and gaps in place', () => {
    const sheets = readXlsx(sampleXlsx());
    expect(sheets.map((s) => s.name)).toEqual(['晚宴']);
    expect(sheets[0].rows).toEqual([
      ['晚宴流程'], [], ['時間', '新人', '姊妹', '備註'],
      ['17:30', '宣讀誓詞', '遞戒指', '第一行\n第二行'],
      ['18:00', '', '影相'],
    ]);
  });
  it('gives the same result as pasting the sheet, below a title row', () => {
    const { drafts, errors } = parseRundownTable(rowsToTsv(readXlsx(sampleXlsx())[0].rows));
    expect(errors).toEqual([]);
    expect(drafts.map((d) => [d.startTime, d.title, d.assignedHelpers[0].name, d.notes])).toEqual([
      ['17:30', '宣讀誓詞', '新人', '第一行\n第二行'],
      ['17:30', '遞戒指', '姊妹', '第一行\n第二行'],
      ['18:00', '影相', '姊妹', ''],
    ]);
  });
  it('rejects anything that is not a workbook', () => {
    expect(() => readXlsx(strToU8('hello'))).toThrow();
    expect(() => readXlsx(zipSync({ 'a.txt': strToU8('x') }))).toThrow();
  });
  it('rounds Excel times to the minute', () => {
    expect(serialToClock(0.9999999)).toBe('00:00');
    expect(serialToClock(0.6875)).toBe('16:30');
  });
});

describe('import reporting', () => {
  it('names columns it did not read and accepts unformatted Excel times', () => {
    const { drafts, ignoredColumns } = parseRundownTable('時間\t流程\t預算\n0.6875\t彩排\t100');
    expect(ignoredColumns).toEqual(['預算']);
    expect(drafts[0].startTime).toBe('16:30');
  });
});
