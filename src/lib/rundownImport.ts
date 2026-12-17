/**
 * Paste / file import for 大日流程. Accepts rows copied from Excel or
 * Google Sheets (TSV), or CSV. Pure: returns drafts for a preview; it
 * writes nothing.
 *
 * Columns are matched by header name. Without a header the order is
 * 時間, 標題, 負責人, 備註. A column headed with a role name (新人 /
 * 兄弟 / 姊妹 / 餐飲部同事 …) is read as that role's tasks.
 */
import {
  DEFAULT_ROLES,
  computeMinutesBetween,
  inferGroup,
  nameKey,
  nameOnlyAssignee,
  parseHHMMToMinutes,
  type Assignee,
  type RundownEntry,
} from './rundownPure';

export type RundownDraft = Omit<RundownEntry, 'id'> & {
  startTime: string;
  durationMin: number;
  title: string;
  group: string;
  assignedHelpers: Assignee[];
};

export type ImportResult = {
  drafts: RundownDraft[];
  /** Rows that could not be used, with a 1-based line number. */
  errors: { line: number; reason: string }[];
  /** Rows whose end time was not given and was estimated. */
  estimatedEnds: number;
  /** Header names that matched nothing, so their cells were not read. */
  ignoredColumns: string[];
};

export const MAX_IMPORT_ROWS = 400;

export function splitTable(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const delim = text.includes('\t') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delim) {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim()));
}

const hhmm = (h: number, m: number) =>
  `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

// Column headings read as a role's task column, besides DEFAULT_ROLES
// and the names already used in the project.
const ROLE_HEADINGS = [
  '新郎', '新娘', '兄弟團', '姊妹團', '伴郎', '伴娘', '司儀', '大妗姐', '化妝師', '攝影',
  '攝錄', '攝影師/攝錄師', '酒店', '場地', '父母', '雙方父母', '主婚人', '證婚人', '律師',
  '統籌師', '音響', 'dj',
];

/** "16:30", "4:30 PM", "下午4:30", "1630", "9am", "16:30:00" → "HH:MM". */
export function parseClock(input: string): string | null {
  const s = input.normalize('NFKC').trim().toLowerCase();
  const pm = /p\.?m|下午|晚上|夜晚|晏晝/.test(s);
  const am = /a\.?m|上午|朝早|早上|凌晨/.test(s);
  // An Excel time without its formatting: a fraction of a day.
  if (/^0?\.\d{2,}$/.test(s)) {
    const total = Math.round(parseFloat(s) * 24 * 60) % (24 * 60);
    return hhmm(Math.floor(total / 60), total % 60);
  }
  const bare = s.replace(/[ap]\.?m\.?|上午|下午|朝早|早上|凌晨|晚上|夜晚|晏晝/g, '').trim();
  let m = bare.match(/^(\d{1,2})[:.時点點](\d{2})(?::\d{2})?分?$/);
  if (!m) m = bare.match(/^(\d{2})(\d{2})$/);
  if (!m && (am || pm)) m = bare.match(/^(\d{1,2})()[時点點]?$/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2] ? parseInt(m[2], 10) : 0;
  if (h > 23 || min > 59) return null;
  if (pm && h < 12) h += 12;
  if (am && h === 12) h = 0;
  return hhmm(h, min);
}

/** One cell holding a start, or "start-end". Undefined when it is not a time. */
export function parseTimeCell(cell: string): { start: string; end?: string } | null {
  const parts = cell
    .normalize('NFKC')
    .split(/\s*(?:-|–|—|~|→|至|到|\bto\b)\s*/i)
    .filter(Boolean);
  if (parts.length === 0 || parts.length > 2) return null;
  const start = parseClock(parts[0]);
  if (!start) return null;
  if (parts.length === 1) return { start };
  const end = parseClock(parts[1]);
  return end ? { start, end } : null;
}

type Col = 'time' | 'end' | 'title' | 'people' | 'notes' | 'location' | 'cue';
const HEADERS: [Col, RegExp][] = [
  ['end', /^(結束|完結|完)(時間)?$|^end( ?time)?$/i],
  ['time', /^(開始)?時間$|^時段$|^開始$|^(start ?)?time$|^start$/i],
  ['title', /^(流程|標題|項目|內容|環節|活動)(標題|內容|項目)?$|^(title|event|item|activity)$/i],
  ['people', /^(負責人|負責|人員|角色|兄弟姊妹)$|^(assignees?|role|owner|who)$/i],
  ['notes', /^(備註|備注|註|注意事項)$|^(notes?|remarks?)$/i],
  ['location', /^(地點|場地|位置)$|^(location|venue|place)$/i],
  ['cue', /^(音樂|歌|歌曲|cue|音樂 ?\/ ?cue|音樂cue)$|^music( cue)?$/i],
];

export function parseRundownTable(
  input: string,
  opts: { knownNames?: string[]; resolve?: (name: string) => Assignee } = {},
): ImportResult {
  const resolve = opts.resolve || nameOnlyAssignee;
  const known = new Set([...DEFAULT_ROLES, ...ROLE_HEADINGS, ...(opts.knownNames || [])].map(nameKey));
  const table = splitTable(input);
  const errors: ImportResult['errors'] = [];

  const cols = new Map<number, Col>();
  const roleCols = new Map<number, string>();
  const ignoredColumns: string[] = [];
  let first = table.findIndex((r) => r.some(Boolean));
  if (first < 0) return { drafts: [], errors: [], estimatedEnds: 0, ignoredColumns };
  const isHeader = (r: string[]) =>
    r.filter(Boolean).length > 1 &&
    r.some((c) => HEADERS[1][1].test(c)) &&
    !r.some((c) => parseTimeCell(c) !== null);
  // Sheets often open with a title and a few lines above the header.
  const headerAt = table.slice(first, first + 10).findIndex(isHeader);
  if (headerAt > 0) first += headerAt;
  // A header has a recognised time column and no actual time in it.
  const head = table[first];
  if (headerAt >= 0) {
    head.forEach((c, i) => {
      const hit = HEADERS.find(([name, re]) => re.test(c) && ![...cols.values()].includes(name));
      if (hit) cols.set(i, hit[0]);
      else if (c && known.has(nameKey(c))) roleCols.set(i, c);
      else if (c) ignoredColumns.push(c);
    });
    first += 1;
  } else {
    (['time', 'title', 'people', 'notes'] as Col[]).forEach((c, i) => cols.set(i, c));
  }

  type Raw = { draft: RundownDraft; end?: string };
  const raws: Raw[] = [];
  let lastTime: { start: string; end?: string } | null = null;

  for (let r = first; r < table.length; r++) {
    const cells = table[r];
    if (!cells.some(Boolean)) continue;
    if (raws.length >= MAX_IMPORT_ROWS) {
      errors.push({ line: r + 1, reason: `一次最多匯入 ${MAX_IMPORT_ROWS} 項，之後嘅行冇讀取` });
      break;
    }
    const get = (c: Col) => {
      for (const [i, name] of cols) if (name === c) return cells[i] || '';
      return '';
    };
    const timeCell = get('time');
    let time: { start: string; end?: string } | null = lastTime;
    if (timeCell) {
      time = parseTimeCell(timeCell);
      if (!time) {
        errors.push({ line: r + 1, reason: `睇唔明時間「${timeCell.slice(0, 20)}」` });
        continue;
      }
      const endCell = get('end');
      if (endCell) {
        const end = parseClock(endCell);
        if (!end) {
          errors.push({ line: r + 1, reason: `睇唔明結束時間「${endCell.slice(0, 20)}」` });
          continue;
        }
        time = { start: time.start, end };
      }
      lastTime = time;
    }
    // Merged time cells in a sheet paste as blanks: carry the row above.
    if (!time) {
      errors.push({ line: r + 1, reason: '冇時間' });
      continue;
    }
    const [title, ...titleRest] = get('title').split('\n').map((s) => s.trim()).filter(Boolean);
    const notes = [...titleRest, get('notes')].filter(Boolean).join('\n');
    const people: Assignee[] = [];
    const addPerson = (name: string, task?: string) => {
      const p = resolve(name);
      const at = people.find((x) => x.id === p.id);
      if (at) {
        if (task) at.task = at.task ? `${at.task}\n${task}` : task;
      } else people.push(task ? { ...p, task } : p);
    };
    get('people')
      .split(/[、,，/;；\n&＆+＋]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((n) => addPerson(n));

    const push = (t: string, n: string, who: Assignee[]) => {
      const location = get('location');
      const cue = get('cue');
      raws.push({
        end: time?.end,
        draft: {
          startTime: (time as { start: string }).start,
          durationMin: 30,
          title: t,
          location,
          notes: n,
          cue,
          group: 'prep',
          assignedHelpers: who,
        },
      });
    };
    const tasks = [...roleCols].filter(([i]) => cells[i]);
    if (title) {
      tasks.forEach(([i, role]) => addPerson(role, cells[i]));
      push(title, notes, people);
    } else if (tasks.length > 0) {
      tasks.forEach(([i, role]) => {
        const [t, ...rest] = cells[i].split('\n').map((s) => s.trim()).filter(Boolean);
        push(t, [...rest, notes].filter(Boolean).join('\n'), [resolve(role)]);
      });
    } else {
      errors.push({ line: r + 1, reason: '冇流程標題' });
    }
  }

  // No end given: run until the next later start, 5–60 minutes.
  let estimatedEnds = 0;
  const starts = raws
    .map((x) => parseHHMMToMinutes(x.draft.startTime) as number)
    .sort((a, b) => a - b);
  const drafts: RundownDraft[] = [];
  raws.forEach(({ draft, end }) => {
    if (end && end !== draft.startTime) {
      draft.durationMin = computeMinutesBetween(draft.startTime, end);
    } else {
      estimatedEnds += 1;
      const at = parseHHMMToMinutes(draft.startTime) as number;
      const next = starts.find((s) => s > at);
      draft.durationMin = next === undefined ? 30 : Math.min(60, Math.max(5, next - at));
    }
    draft.group = inferGroup(draft.startTime, draft.title, drafts as unknown as RundownEntry[]);
    drafts.push(draft);
  });
  return { drafts, errors, estimatedEnds, ignoredColumns };
}

/** Same start and title as something already there. */
export function isDuplicateOf(
  d: { startTime?: string; title?: string },
  entries: RundownEntry[],
): boolean {
  return entries.some(
    (e) => e.startTime === d.startTime && nameKey(e.title) === nameKey(d.title),
  );
}
