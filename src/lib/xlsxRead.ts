/**
 * Minimal .xlsx reader for the rundown import: sheet names and cell
 * text, nothing else (no formulas, styles only to recognise times).
 *
 * Loaded on demand. Runs in the browser; the file is never uploaded.
 */
import { unzipSync, strFromU8 } from 'fflate';

export type XlsxSheet = { name: string; rows: string[][] };

const MAX_PART_BYTES = 20 * 1024 * 1024;
const MAX_ROWS = 2000;
const MAX_COLS = 60;

export class XlsxError extends Error {}

function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new XlsxError('broken xml');
  }
  return doc;
}

// Match on local name: some exporters prefix every element ("x:row").
const all = (node: Document | Element, tag: string) =>
  Array.from(node.getElementsByTagNameNS('*', tag));

/** Text of a shared or inline string, joining rich-text runs, skipping phonetic hints. */
function richText(node: Element): string {
  return all(node, 't')
    .filter((t) => (t.parentNode as Element | null)?.localName !== 'rPh')
    .map((t) => t.textContent || '')
    .join('');
}

function columnIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.match(/^[A-Z]+/)?.[0] || '') n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

const hasTimeCode = (code: string) =>
  /h/i.test(code.replace(/"[^"]*"|\\.|\[(?!h+\])[^\]]*\]/gi, ''));
// Built-in number formats that show a time of day.
const BUILTIN_TIME = new Set([18, 19, 20, 21, 22, 46]);

/** For each cell style index: does it display a time? */
function timeStyles(stylesXml: string | null): boolean[] {
  if (!stylesXml) return [];
  const doc = parseXml(stylesXml);
  const custom = new Map<number, string>();
  all(doc, 'numFmt').forEach((f) =>
    custom.set(Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') || ''),
  );
  const xfs = all(doc, 'cellXfs')[0];
  if (!xfs) return [];
  return all(xfs, 'xf').map((xf) => {
    const id = Number(xf.getAttribute('numFmtId'));
    const code = custom.get(id);
    return code === undefined ? BUILTIN_TIME.has(id) : hasTimeCode(code);
  });
}

/** Excel stores a time as a fraction of a day (0.729166… = 17:30). */
export function serialToClock(serial: number): string {
  const min = Math.round((serial - Math.floor(serial)) * 24 * 60) % (24 * 60);
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

export function readXlsx(bytes: Uint8Array): XlsxSheet[] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        const wanted =
          /^xl\/(workbook|sharedStrings|styles)\.xml$|^xl\/_rels\/workbook\.xml\.rels$|^xl\/worksheets\/[^/]+\.xml$/i.test(
            f.name,
          );
        if (wanted && f.originalSize > MAX_PART_BYTES) throw new XlsxError('too large');
        return wanted;
      },
    });
  } catch (err) {
    if (err instanceof XlsxError) throw err;
    throw new XlsxError('not an xlsx file');
  }
  const part = (name: string) => {
    const key = Object.keys(files).find((k) => k.toLowerCase() === name.toLowerCase());
    return key ? strFromU8(files[key]) : null;
  };
  const workbook = part('xl/workbook.xml');
  const rels = part('xl/_rels/workbook.xml.rels');
  if (!workbook || !rels) throw new XlsxError('not an xlsx file');

  const targets = new Map(
    all(parseXml(rels), 'Relationship').map((r) => [
      r.getAttribute('Id'),
      (r.getAttribute('Target') || '').replace(/^\/?(xl\/)?/, 'xl/'),
    ]),
  );
  const sharedXml = part('xl/sharedStrings.xml');
  const shared = sharedXml ? all(parseXml(sharedXml), 'si').map(richText) : [];
  const isTime = timeStyles(part('xl/styles.xml'));

  const cellText = (c: Element): string => {
    const type = c.getAttribute('t');
    if (type === 'inlineStr') return richText(c);
    const v = all(c, 'v')[0]?.textContent ?? '';
    if (type === 's') return shared[Number(v)] ?? '';
    if (type === 'e') return '';
    if (type === 'str' || type === 'b' || v === '') return v;
    const n = Number(v);
    if (Number.isFinite(n) && isTime[Number(c.getAttribute('s') || 0)]) return serialToClock(n);
    return v;
  };

  const out: XlsxSheet[] = [];
  all(parseXml(workbook), 'sheet').forEach((s) => {
    const state = s.getAttribute('state');
    if (state === 'hidden' || state === 'veryHidden') return;
    const rid =
      s.getAttribute('r:id') ||
      Array.from(s.attributes).find((a) => a.localName === 'id')?.value ||
      '';
    const xml = part(targets.get(rid) || '');
    if (!xml) return; // e.g. a chart sheet
    const rows: string[][] = [];
    let nextRow = 0;
    all(parseXml(xml), 'row').forEach((row) => {
      const at = Number(row.getAttribute('r')) - 1;
      const r = Number.isInteger(at) && at >= 0 ? at : nextRow;
      nextRow = r + 1;
      if (r >= MAX_ROWS) return;
      const cells: string[] = [];
      let nextCol = 0;
      all(row, 'c').forEach((c) => {
        const ref = c.getAttribute('r');
        const col = ref ? columnIndex(ref) : nextCol;
        nextCol = col + 1;
        if (col < 0 || col >= MAX_COLS) return;
        while (cells.length < col) cells.push('');
        cells[col] = cellText(c).trim();
      });
      while (rows.length < r) rows.push([]);
      rows[r] = cells;
    });
    out.push({ name: s.getAttribute('name') || `Sheet${out.length + 1}`, rows });
  });
  return out;
}

/** The same text you would get by copying the sheet and pasting it. */
export function rowsToTsv(rows: string[][]): string {
  const width = Math.max(1, ...rows.map((r) => r.length));
  return rows
    .map((r) =>
      Array.from({ length: Math.max(2, width) }, (_, i) => {
        const v = r[i] || '';
        return /["\t\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
      }).join('\t'),
    )
    .join('\n');
}
