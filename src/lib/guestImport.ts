/**
 * Paste / file import for the guest list. Pure: returns rows for a
 * preview and writes nothing.
 *
 * Columns are matched by header name (Chinese or English). Without a
 * header the order is 姓名, 電話, 電郵, 組別, 人數.
 */
import { splitTable } from './rundownImport';

export type GuestDraft = {
  line: number;
  name: string;
  phone: string;
  email: string;
  group: string;
  headCount: number;
};

export type GuestImportResult = {
  drafts: GuestDraft[];
  errors: { line: number; reason: string }[];
  ignoredColumns: string[];
};

type GuestLike = { name?: string; phone?: string; email?: string };

// All rows are saved in one Firestore batch (limit 500 writes), so an
// import either lands completely or not at all.
export const MAX_GUEST_ROWS = 450;
export const MAX_HEAD_COUNT = 10;
export const GUEST_GROUPS = ['男家親戚', '女家親戚', '男家朋友', '女家朋友', '同事', 'VIP', '其他'];

type Col = 'name' | 'phone' | 'email' | 'group' | 'headCount';
const ORDER: Col[] = ['name', 'phone', 'email', 'group', 'headCount'];
const HEADERS: [Col, RegExp][] = [
  ['name', /^(嘉賓|賓客|客人|聯絡人)?(姓名|名字|名稱|名)$|^(嘉賓|賓客|客人)$|^(full |guest )?name$|^guest$/i],
  ['phone', /^(聯絡|手提|流動)?(電話|手機|手提)(號碼)?$|^(mobile|phone|tel|telephone|whatsapp|contact)( ?(no\.?|number))?$/i],
  ['email', /^(電郵|電子郵件|電子郵箱|郵箱)(地址)?$|^e-?mail( address)?$/i],
  ['group', /^(組別|群組|分組|類別|關係)$|^(group|category|relation|relationship|side)$/i],
  ['headCount', /^(出席|邀請|賓客|嘉賓)?(人數|位數)$|^(head ?count|party ?size|pax|count|guests|seats|(no\.?|number) of (guests|people))$/i],
];

const clean = (value: string) => value.normalize('NFKC').replace(/\s+/g, ' ').trim();
const heading = (cell: string): Col | undefined => {
  const text = clean(cell).replace(/[*:]+$/, '').replace(/ ?\([^)]*\)$/, '').trim();
  return HEADERS.find(([, re]) => re.test(text))?.[0];
};

/** Digits only, without the Hong Kong country code. */
export function phoneKey(phone: string | undefined): string {
  const digits = (phone || '').normalize('NFKC').replace(/\D/g, '').replace(/^00/, '');
  return digits.length === 11 && digits.startsWith('852') ? digits.slice(3) : digits;
}

function parseHeadCount(cell: string): number | null {
  if (!cell) return 1;
  const m = clean(cell).match(/^(\d{1,3})(?:\.0+)?\s*(?:位|人|個|pax)?$/i);
  const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= MAX_HEAD_COUNT ? n : null;
}

export function parseGuestTable(input: string): GuestImportResult {
  const table = splitTable(input);
  const errors: GuestImportResult['errors'] = [];
  const ignoredColumns: string[] = [];
  const drafts: GuestDraft[] = [];
  let first = table.findIndex((r) => r.some(Boolean));
  if (first < 0) return { drafts, errors, ignoredColumns };

  // Sheets often open with a title line above the header.
  const isHeader = (r: string[]) => {
    const hits = r.filter(Boolean).map(heading);
    return hits.includes('name') && hits.filter(Boolean).length >= Math.min(2, hits.length);
  };
  const headerAt = table.slice(first, first + 10).findIndex(isHeader);
  const cols = new Map<Col, number>();
  if (headerAt >= 0) {
    table[first + headerAt].forEach((cell, i) => {
      if (!cell) return;
      const col = heading(cell);
      if (col && !cols.has(col)) cols.set(col, i);
      else ignoredColumns.push(cell);
    });
    first += headerAt + 1;
  } else {
    ORDER.forEach((col, i) => cols.set(col, i));
  }

  for (let r = first; r < table.length; r++) {
    const get = (col: Col) => {
      const at = cols.get(col);
      return at === undefined ? '' : clean(table[r][at] || '');
    };
    if (!ORDER.some(get)) continue;
    const line = r + 1;
    if (drafts.length >= MAX_GUEST_ROWS) {
      errors.push({ line, reason: `一次最多匯入 ${MAX_GUEST_ROWS} 位，之後嘅行冇讀取` });
      break;
    }
    const fail = (reason: string) => errors.push({ line, reason });
    const name = get('name').slice(0, 120);
    const phone = get('phone');
    const email = get('email').toLowerCase();
    const headCount = parseHeadCount(get('headCount'));
    const digits = phoneKey(phone).length;
    if (!name) fail('冇姓名');
    else if (phone && (digits < 8 || digits > 15 || /[^\d\s()+.-]/.test(phone))) {
      fail(`${name}：電話「${phone.slice(0, 20)}」唔正確`);
    } else if (email && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email)) {
      fail(`${name}：電郵「${email.slice(0, 40)}」唔正確`);
    } else if (headCount === null) {
      fail(`${name}：人數要係 1 至 ${MAX_HEAD_COUNT}`);
    } else {
      drafts.push({ line, name, phone, email, group: get('group').slice(0, 20) || '其他', headCount });
    }
  }
  return { drafts, errors, ignoredColumns };
}

/**
 * Same name plus the same phone or email. When neither side has a
 * contact that can be compared, the same name alone counts, so pasting
 * a names-only list twice does not double it.
 */
export function isSameGuest(a: GuestLike, b: GuestLike): boolean {
  const name = (g: GuestLike) => clean(g.name || '').toLowerCase();
  if (!name(a) || name(a) !== name(b)) return false;
  const pairs = [
    [phoneKey(a.phone), phoneKey(b.phone)],
    [clean(a.email || '').toLowerCase(), clean(b.email || '').toLowerCase()],
  ].filter(([x, y]) => x && y);
  return pairs.length === 0 || pairs.some(([x, y]) => x === y);
}

/** Split drafts into new guests and ones already listed or repeated. */
export function splitDuplicates(drafts: GuestDraft[], existing: GuestLike[]) {
  const fresh: GuestDraft[] = [];
  const duplicates: GuestDraft[] = [];
  for (const draft of drafts) {
    const seen = existing.some((g) => isSameGuest(draft, g)) || fresh.some((g) => isSameGuest(draft, g));
    (seen ? duplicates : fresh).push(draft);
  }
  return { fresh, duplicates };
}
