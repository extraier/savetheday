/**
 * Pure helpers for 大日流程 (rundown): time arithmetic, category
 * inference, the assignee/people model, and save-time warnings.
 *
 * No React and no Firebase, so every rule here is unit-testable.
 * Storage shape is unchanged: `startTime` ("HH:MM") + `durationMin`.
 */

// ---------- Types ----------
export type Assignee = {
  id: string;
  name: string;
  uid: string;
  /** Optional: what this person does in this entry. */
  task?: string;
};

export type RundownEntry = {
  id: string;
  startTime?: string;
  durationMin?: number;
  title?: string;
  location?: string;
  notes?: string;
  cue?: string;
  group?: string;
  assignedHelpers?: Assignee[];
  assignedVendorUid?: string | null;
  assignedVendorName?: string | null;
};

export type HelperDoc = {
  id: string;
  email?: string;
  displayName?: string;
  name?: string;
  helperUid?: string;
  status?: string;
  _src?: string;
};

export type OwnerNames = { boyName?: string; girlName?: string } | null | undefined;

// ---------- Time ----------
const DAY_MIN = 24 * 60;
export const LONG_ENTRY_MIN = 4 * 60;

export function parseHHMMToMinutes(s: unknown): number | null {
  if (typeof s !== 'string') return null;
  const m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (h > 24 || min > 59) return null;
  return h * 60 + min;
}

export function addMinutesToHHMM(startHHMM: string, addMin: number): string {
  const base = parseHHMMToMinutes(startHHMM);
  if (base === null) return startHHMM || '';
  const total = base + (Number.isFinite(addMin) ? addMin : 0);
  const wrapped = ((total % DAY_MIN) + DAY_MIN) % DAY_MIN;
  const hh = Math.floor(wrapped / 60);
  const mm = wrapped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function computeEndHHMM(startHHMM: string, durationMin: number): string {
  if (!startHHMM) return '';
  return addMinutesToHHMM(startHHMM, durationMin || 0);
}

/** Minutes from start to end; an end before start means the next day. */
export function computeMinutesBetween(startHHMM: string, endHHMM: string): number {
  const a = parseHHMMToMinutes(startHHMM);
  const b = parseHHMMToMinutes(endHHMM);
  if (a === null || b === null) return 30;
  return b >= a ? b - a : b + DAY_MIN - a;
}

export function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} 分鐘`;
  return m === 0 ? `${h} 小時` : `${h} 小時 ${m} 分鐘`;
}

// ---------- Form time state ----------
export type TimeDraft = {
  startTime: string;
  endTime: string;
  /** True once the user set the end, or when editing a saved entry. */
  endTouched: boolean;
  /** The duration an auto-suggested end keeps. */
  baseDurationMin: number;
  /** Explicit "ends the next day" override. */
  crossesMidnight: boolean;
};

export function timeDraftFrom(
  startTime: string,
  durationMin: number,
  endTouched: boolean,
): TimeDraft {
  const start = parseHHMMToMinutes(startTime);
  return {
    startTime,
    endTime: computeEndHHMM(startTime, durationMin),
    endTouched,
    baseDurationMin: durationMin,
    crossesMidnight: start !== null && start + durationMin >= DAY_MIN,
  };
}

/** The override only means something while the end is not after the start. */
function settleMidnight(t: TimeDraft): TimeDraft {
  const a = parseHHMMToMinutes(t.startTime);
  const b = parseHHMMToMinutes(t.endTime);
  if (a === null || b === null || b <= a) return t;
  return t.crossesMidnight ? { ...t, crossesMidnight: false } : t;
}

/**
 * Change the start. An end the user set is NEVER changed. An end
 * nobody has touched follows the start and keeps the fixed base
 * duration — never a gap measured mid-typing, which is how ends used
 * to turn into start+3 or start+12 minutes.
 */
export function withStartTime(t: TimeDraft, startTime: string): TimeDraft {
  if (t.endTouched || parseHHMMToMinutes(startTime) === null) {
    return settleMidnight({ ...t, startTime });
  }
  return timeDraftFrom(startTime, t.baseDurationMin, false);
}

export function withEndTime(t: TimeDraft, endTime: string): TimeDraft {
  return settleMidnight({ ...t, endTime, endTouched: true });
}

export type TimeCheck =
  | { ok: true; durationMin: number }
  | { ok: false; reason: 'incomplete' | 'same' | 'end-before-start' };

export function checkTimeDraft(t: TimeDraft): TimeCheck {
  const a = parseHHMMToMinutes(t.startTime);
  const b = parseHHMMToMinutes(t.endTime);
  if (a === null || b === null) return { ok: false, reason: 'incomplete' };
  if (a === b) return { ok: false, reason: 'same' };
  if (b < a && !t.crossesMidnight) return { ok: false, reason: 'end-before-start' };
  return { ok: true, durationMin: computeMinutesBetween(t.startTime, t.endTime) };
}

// ---------- Categories ----------
export const RUNDOWN_GROUP_LABELS: Record<string, string> = {
  prep: '準備 / 化妝',
  travel: '出門 / 車隊',
  ceremony: '敬茶 / 過大禮',
  reception: '到場 / 行禮',
  banquet: '婚宴 / 敬酒',
  after: '送客 / 結尾',
};

const TITLE_GROUP_HINTS: [RegExp, string][] = [
  [/送客|執拾|收拾|散席|結帳|找數/, 'after'],
  [/化妝|梳洗|梳頭|set\s*頭|早餐|午膳|午餐|集合|換衫|準備/i, 'prep'],
  [/出門|車隊|花車|出發|接新娘|迎親|玩遊戲|玩新郎|前往/, 'travel'],
  [/敬茶|奉茶|斟茶|過大禮|上契/, 'ceremony'],
  [/敬酒|祝酒|上菜|道菜|切蛋糕|開席|入席|二次進場|晚宴|遊戲環節/, 'banquet'],
  [/証婚|證婚|行禮|簽到|迎賓|接待|到場|彩排|大合照/, 'reception'],
];

/** A suggestion only: title wording first, then the nearby entry, then the clock. */
export function inferGroup(
  startTime: string,
  title = '',
  entries: RundownEntry[] = [],
): string {
  const hit = TITLE_GROUP_HINTS.find(([re]) => re.test(title));
  if (hit) return hit[1];
  const t = parseHHMMToMinutes(startTime);
  if (t === null) return 'prep';
  let nearest: RundownEntry | null = null;
  let nearestAt = -1;
  entries.forEach((e) => {
    const at = parseHHMMToMinutes(e.startTime);
    if (at === null || !e.group || at > t || t - at > 60 || at < nearestAt) return;
    nearest = e;
    nearestAt = at;
  });
  if (nearest) return (nearest as RundownEntry).group as string;
  if (t < 4 * 60) return 'after';
  if (t < 9 * 60) return 'prep';
  if (t < 11 * 60) return 'travel';
  if (t < 14 * 60) return 'ceremony';
  if (t < 18 * 60 + 30) return 'reception';
  if (t < 22 * 60 + 45) return 'banquet';
  return 'after';
}

// ---------- People ----------
export const DEFAULT_ROLES = [
  '新人',
  '兄弟',
  '姊妹',
  'MC',
  '統籌',
  '餐飲部同事',
  '攝影師',
  'MUA',
];

export function nameKey(name: unknown): string {
  return String(name ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function isOwnerId(id: unknown): boolean {
  return id === 'owner-boy' || id === 'owner-girl';
}

export function ownerAssignees(ownerNames: OwnerNames): Assignee[] {
  const out: Assignee[] = [];
  if (ownerNames?.boyName) {
    out.push({ id: 'owner-boy', name: ownerNames.boyName, uid: 'owner-boy' });
  }
  if (ownerNames?.girlName) {
    out.push({ id: 'owner-girl', name: ownerNames.girlName, uid: 'owner-girl' });
  }
  return out;
}

export function helperLabel(h: HelperDoc): string {
  return h.displayName || h.name || h.email || '?';
}

/**
 * Suffix for a helper who could be picked but would never see the item:
 * assigned work only shows on the helper's 任務／大日 tabs, which need
 * canViewChecklist.
 */
export function helperNoTasksHint(h: { perms?: Record<string, unknown> | null }): string {
  if (!h?.perms || typeof h.perms !== 'object') return '';
  return h.perms.canViewChecklist === true ? '' : '（未開任務權限，佢睇唔到）';
}

export function helperToAssignee(h: HelperDoc): Assignee {
  return { id: h.id, name: helperLabel(h), uid: h.helperUid || '' };
}

/** One row per email; the registered /helpers row wins over a pending invite. */
export function dedupeHelpers(helpers: HelperDoc[] = []): HelperDoc[] {
  const byEmail = new Map<string, HelperDoc>();
  helpers.forEach((h) => {
    const key = (h.email || h.id || '').toLowerCase();
    if (!key || h.status === 'revoked') return;
    const cur = byEmail.get(key);
    if (!cur || (h._src === 'helpers' && cur._src !== 'helpers')) byEmail.set(key, h);
  });
  return Array.from(byEmail.values()).sort((a, b) =>
    helperLabel(a).localeCompare(helperLabel(b)),
  );
}

export function nameOnlyAssignee(name: string): Assignee {
  const clean = name.normalize('NFKC').trim().replace(/\s+/g, ' ');
  return { id: `name-${nameKey(clean)}`, name: clean, uid: '' };
}

/**
 * Name-only people and roles offered in every picker: the default
 * roles plus every name already used in this event. Derived from the
 * saved items, so a name typed once is there next time, for the
 * co-owner too, without a new collection or an invite.
 */
export function collectNameOnlyPeople(
  items: { assignedHelpers?: Assignee[] }[] = [],
  helpers: HelperDoc[] = [],
  ownerNames?: OwnerNames,
): Assignee[] {
  const taken = new Set<string>([
    ...ownerAssignees(ownerNames).map((o) => nameKey(o.name)),
    ...dedupeHelpers(helpers).map((h) => nameKey(helperLabel(h))),
  ]);
  const roles = [...DEFAULT_ROLES];
  // Without saved names the couple would otherwise not be selectable.
  if (!ownerNames?.girlName) roles.splice(1, 0, '新娘');
  if (!ownerNames?.boyName) roles.splice(1, 0, '新郎');
  const out: Assignee[] = [];
  const push = (name: string) => {
    const key = nameKey(name);
    if (!key || taken.has(key)) return;
    taken.add(key);
    out.push(nameOnlyAssignee(name));
  };
  roles.forEach(push);
  const used: string[] = [];
  items.forEach((it) =>
    (it.assignedHelpers || []).forEach((h) => {
      if (h?.name && !h.uid) used.push(h.name);
    }),
  );
  used.sort((a, b) => a.localeCompare(b, 'zh-Hant')).forEach(push);
  return out;
}

/** The couple member or the single invited helper with this name, if any. */
export function findKnownPerson(
  name: string,
  helpers: HelperDoc[] = [],
  ownerNames?: OwnerNames,
): Assignee | null {
  const key = nameKey(name);
  if (!key) return null;
  const owner = ownerAssignees(ownerNames).find((o) => nameKey(o.name) === key);
  if (owner) return owner;
  const hits = dedupeHelpers(helpers).filter((h) => nameKey(helperLabel(h)) === key);
  // Two helpers sharing a name are ambiguous: never guess between them.
  return hits.length === 1 ? helperToAssignee(hits[0]) : null;
}

/** Typed name → existing person where there is one, else a name-only person. */
export function resolveTypedName(
  name: string,
  helpers: HelperDoc[] = [],
  ownerNames?: OwnerNames,
): Assignee {
  // 新郎 / 新娘 mean the couple themselves once their names are set.
  const role = { 新郎: 'owner-boy', 新娘: 'owner-girl' }[nameKey(name)];
  const owner = role && ownerAssignees(ownerNames).find((o) => o.id === role);
  return owner || findKnownPerson(name, helpers, ownerNames) || nameOnlyAssignee(name);
}

export function samePerson(a: Assignee, b: Assignee): boolean {
  if (a.id === b.id) return true;
  if (a.uid && b.uid) return a.uid === b.uid;
  return nameKey(a.name) === nameKey(b.name);
}

export function assigneeStatus(a: Assignee, helpers: HelperDoc[] = []): string {
  if (isOwnerId(a.id)) return '新人';
  const h = helpers.find(
    (x) => x.id === a.id || (a.uid && x.helperUid === a.uid),
  );
  if (h && h.status !== 'active') return '已邀請，待接受';
  if (h || a.uid) return '已加入';
  return '只有名，未邀請';
}

export type MergeOffer = {
  name: string;
  target: Assignee;
  updates: { id: string; assignedHelpers: Assignee[] }[];
};

/** Free-typed copies of someone who is also invited (or is the couple). */
export function findMergeOffers(
  entries: RundownEntry[] = [],
  helpers: HelperDoc[] = [],
  ownerNames?: OwnerNames,
): MergeOffer[] {
  const targets = new Map<string, Assignee>();
  entries.forEach((e) =>
    (e.assignedHelpers || []).forEach((h) => {
      if (!h?.name || h.uid) return;
      const known = findKnownPerson(h.name, helpers, ownerNames);
      if (known && (known.id !== h.id || known.uid)) targets.set(nameKey(h.name), known);
    }),
  );
  return Array.from(targets.entries()).map(([key, target]) => {
    const updates: MergeOffer['updates'] = [];
    entries.forEach((e) => {
      const list = e.assignedHelpers || [];
      const stale = list.some(
        (h) => !h.uid && nameKey(h.name) === key && (h.id !== target.id || target.uid),
      );
      if (!stale) return;
      const next: Assignee[] = [];
      list.forEach((h) => {
        const mapped =
          !h.uid && nameKey(h.name) === key
            ? { ...target, ...(h.task ? { task: h.task } : {}) }
            : h;
        const at = next.findIndex((x) => x.id === mapped.id);
        if (at < 0) next.push(mapped);
        else if (mapped.task && !next[at].task) next[at] = mapped;
      });
      updates.push({ id: e.id, assignedHelpers: next });
    });
    return { name: target.name, target, updates };
  });
}

// ---------- Filters ----------
const ROLE_PREFIX = /^\s*[【（([]([^】）)\]]{1,20})[】）)\]]/;

/** Assignee names plus a 「（兄弟）…」-style title prefix naming a known role. */
export function entryPeopleKeys(entry: RundownEntry, knownKeys: Set<string>): Set<string> {
  const keys = new Set<string>();
  (entry.assignedHelpers || []).forEach((h) => {
    const k = nameKey(h.name);
    if (k) keys.add(k);
  });
  const m = (entry.title || '').match(ROLE_PREFIX);
  if (m) {
    m[1].split(/[、,，/&＆+＋]/).forEach((part) => {
      const k = nameKey(part);
      if (knownKeys.has(k)) keys.add(k);
    });
  }
  return keys;
}

export function matchesSearch(entry: RundownEntry, q: string): boolean {
  const needle = nameKey(q);
  if (!needle) return true;
  return [
    entry.title,
    entry.notes,
    entry.cue,
    entry.location,
    entry.assignedVendorName,
    ...(entry.assignedHelpers || []).flatMap((h) => [h.name, h.task]),
  ].some((s) => nameKey(s).includes(needle));
}

// ---------- Save-time warnings ----------
export type RundownWarning = { kind: 'long' | 'duplicate' | 'overlap'; text: string };

function rangeOf(e: RundownEntry): [number, number] | null {
  const a = parseHHMMToMinutes(e.startTime);
  return a === null ? null : [a, a + (e.durationMin || 30)];
}

/**
 * Advisory only. `previous` is the saved version when editing: overlap
 * and duplicate warnings are skipped if time, title and people are
 * unchanged, so fixing a typo in the notes does not nag.
 */
export function findWarnings(
  next: RundownEntry,
  entries: RundownEntry[] = [],
  previous: RundownEntry | null = null,
): RundownWarning[] {
  const out: RundownWarning[] = [];
  const dur = next.durationMin || 0;
  if (dur > LONG_ENTRY_MIN) {
    out.push({
      kind: 'long',
      text: `呢項長達 ${formatDuration(dur)}（${next.startTime} → ${computeEndHHMM(next.startTime || '', dur)}），結束時間係咪打錯？`,
    });
  }
  const people = (e: RundownEntry) =>
    (e.assignedHelpers || []).map((h) => nameKey(h.name)).sort().join('|');
  if (
    previous &&
    previous.startTime === next.startTime &&
    (previous.durationMin || 30) === dur &&
    nameKey(previous.title) === nameKey(next.title) &&
    people(previous) === people(next)
  ) {
    return out;
  }
  const others = entries.filter((e) => e.id !== next.id);
  if (
    others.some(
      (e) => e.startTime === next.startTime && nameKey(e.title) === nameKey(next.title),
    )
  ) {
    out.push({ kind: 'duplicate', text: `${next.startTime} 已經有一項「${next.title}」。` });
  }
  const mine = rangeOf(next);
  if (mine) {
    const clashes: string[] = [];
    others.forEach((e) => {
      const r = rangeOf(e);
      if (!r || r[0] >= mine[1] || mine[0] >= r[1]) return;
      const shared = (next.assignedHelpers || []).filter((h) =>
        (e.assignedHelpers || []).some((x) => samePerson(h, x)),
      );
      if (shared.length === 0) return;
      clashes.push(
        `${shared.map((h) => h.name).join('、')}：同「${e.title || '未命名'}」撞時間（${e.startTime} → ${computeEndHHMM(e.startTime || '', e.durationMin || 30)}）`,
      );
    });
    clashes.slice(0, 3).forEach((text) => out.push({ kind: 'overlap', text }));
    if (clashes.length > 3) {
      out.push({ kind: 'overlap', text: `仲有另外 ${clashes.length - 3} 項撞時間。` });
    }
  }
  return out;
}

/** Use the existing spelling of a location so a stray space or case makes no new filter. */
export function canonicalLocation(value: string, entries: RundownEntry[] = []): string {
  const raw = (value || '').trim();
  const key = nameKey(raw);
  if (!key) return '';
  const hit = entries.find((e) => nameKey(e.location) === key);
  return hit ? (hit.location as string).trim() : raw;
}
