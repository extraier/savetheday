// Test data only.
import { strToU8, zipSync } from 'fflate';

/** A small but structurally real workbook: shared strings, time styles, a hidden sheet. */
export function sampleXlsx(): Uint8Array {
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const strings = ['晚宴流程', '時間', '新人', '姊妹', '備註', '宣讀誓詞', '遞戒指'];
  const s = (ref: string, i: number) => `<c r="${ref}" t="s"><v>${i}</v></c>`;
  return zipSync({
    'xl/workbook.xml': strToU8(
      `<workbook ${ns} xmlns:r="${rel}"><sheets><sheet name="舊稿" sheetId="1" state="hidden" r:id="rId1"/><sheet name="晚宴" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>`,
    ),
    'xl/sharedStrings.xml': strToU8(
      `<sst ${ns}>${strings.map((t) => `<si><r><t>${t.slice(0, 1)}</t></r><r><t>${t.slice(1)}</t></r><rPh><t>讀音</t></rPh></si>`).join('')}</sst>`,
    ),
    'xl/styles.xml': strToU8(
      `<styleSheet ${ns}><numFmts><numFmt numFmtId="164" formatCode="[$-404]h:mm AM/PM"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="20"/></cellXfs></styleSheet>`,
    ),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet ${ns}><sheetData/></worksheet>`),
    'xl/worksheets/sheet2.xml': strToU8(
      `<worksheet ${ns}><sheetData><row r="1">${s('A1', 0)}</row><row r="3">${s('A3', 1)}${s('B3', 2)}${s('C3', 3)}${s('D3', 4)}</row><row r="4"><c r="A4" s="1"><v>0.729166666666667</v></c>${s('B4', 5)}${s('C4', 6)}<c r="D4" t="inlineStr"><is><t>第一行&#10;第二行</t></is></c></row><row r="5"><c r="A5" s="2"><v>45000.75</v></c><c r="C5" t="str"><f>"x"</f><v>影相</v></c></row></sheetData></worksheet>`,
    ),
  });
}
