/**
 * 分享流程連結: pure helpers. Share links and suggestions live in one doc
 * per event that only the callables can reach, so these functions are the
 * whole trust boundary for what a link holder may send.
 */

export const LINK_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;
export const MAX_LINKS = 10;
export const MAX_PENDING_PER_LINK = 30;
/** Answered suggestions kept so the sender can see the answer. */
export const MAX_ANSWERED = 60;
const DAY_MIN = 24 * 60;

export type ShareLink = { id: string; name: string; token: string; showNotes: boolean; createdAt: number };
/** The only fields a link holder can suggest changing. */
export type SlotFields = { title: string; startTime: string; durationMin: number; location: string };
export type Suggestion = {
  id: string;
  linkId: string;
  linkName: string;
  from: string;
  entryId: string | null; // null = a new item
  entryTitle: string;
  before: Partial<SlotFields>;
  change: Partial<SlotFields>;
  note: string;
  status: 'pending' | 'approved' | 'declined';
  at: number;
};

export const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

export const validTime = (value: unknown): value is string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const validDuration = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value < DAY_MIN;

/** A rundown doc's suggestable fields, as the screens show them. */
export function slotFields(doc: Record<string, unknown>): SlotFields {
  return {
    title: text(doc.title, 120),
    startTime: validTime(doc.startTime) ? doc.startTime : '',
    durationMin: validDuration(doc.durationMin) ? doc.durationMin : 0,
    location: text(doc.location, 120),
  };
}

/** What a link holder sees. Helpers, assignees and contacts are never included. */
export function sharedSlots(rundown: Array<Record<string, unknown> & { id: string }>, showNotes: boolean) {
  return rundown
    .map((doc) => ({
      id: doc.id,
      ...slotFields(doc),
      cue: text(doc.cue, 200),
      ...(showNotes ? { notes: typeof doc.notes === 'string' ? doc.notes.trim().slice(0, 500) : '' } : {}),
    }))
    .filter((slot) => slot.title)
    .sort((a, b) => a.startTime.localeCompare(b.startTime) || a.title.localeCompare(b.title));
}

export type Draft = Pick<Suggestion, 'from' | 'entryId' | 'entryTitle' | 'before' | 'change' | 'note'>;

/**
 * Turn what the link holder sent into a stored suggestion. `current` is the
 * rundown item as it is on the server now (null when it is gone). Only
 * fields that really differ are kept. Returns an error code when unusable.
 */
export function buildSuggestion(
  input: unknown,
  current: SlotFields | null,
): { draft: Draft } | { error: 'name' | 'gone' | 'empty' | 'time' } {
  const r = (input ?? {}) as Record<string, unknown>;
  const from = text(r.from, 30);
  if (!from) return { error: 'name' };
  const note = text(r.note, 300);
  const sent = (r.change ?? {}) as Record<string, unknown>;
  const change: Partial<SlotFields> = {};
  if (sent.startTime !== undefined) {
    if (!validTime(sent.startTime)) return { error: 'time' };
    change.startTime = sent.startTime;
  }
  if (sent.durationMin !== undefined) {
    if (!validDuration(sent.durationMin)) return { error: 'time' };
    change.durationMin = sent.durationMin;
  }
  if (sent.title !== undefined && text(sent.title, 120)) change.title = text(sent.title, 120);
  if (sent.location !== undefined) change.location = text(sent.location, 120);

  if (!r.entryId) {
    if (!change.title || !change.startTime) return { error: 'empty' };
    return { draft: { from, entryId: null, entryTitle: change.title, before: {}, change: { durationMin: 30, location: '', ...change }, note } };
  }
  if (!current) return { error: 'gone' };
  const before: Partial<SlotFields> = {};
  for (const key of Object.keys(change) as Array<keyof SlotFields>) {
    if (change[key] === current[key]) delete change[key];
    else Object.assign(before, { [key]: current[key] });
  }
  if (Object.keys(change).length === 0 && !note) return { error: 'empty' };
  return { draft: { from, entryId: String(r.entryId), entryTitle: current.title, before, change, note } };
}

/** True when the couple edited the same fields after the suggestion was sent. */
export const hasMoved = (s: Suggestion, current: SlotFields): boolean =>
  (Object.keys(s.change) as Array<keyof SlotFields>).some((key) => current[key] !== s.before[key]);

/** Keeps every pending suggestion and only the newest answered ones. */
export function trimSuggestions(list: Suggestion[]): Suggestion[] {
  const answered = list.filter((s) => s.status !== 'pending').sort((a, b) => b.at - a.at).slice(0, MAX_ANSWERED);
  const keep = new Set(answered.map((s) => s.id));
  return list.filter((s) => s.status === 'pending' || keep.has(s.id));
}

export const storedLinks = (value: unknown): ShareLink[] =>
  Array.isArray(value) ? value.filter((l) => l && typeof l.id === 'string' && LINK_TOKEN_PATTERN.test(l.token)) : [];

export const storedSuggestions = (value: unknown): Suggestion[] =>
  Array.isArray(value) ? value.filter((s) => s && typeof s.id === 'string' && s.change && s.before) : [];

const FIELD_LABEL: Record<keyof SlotFields, string> = { startTime: '時間', durationMin: '長度', title: '名稱', location: '地點' };

/** One line for the couple's bell. */
export function alertText(d: Draft): string {
  if (!d.entryId) return `提議加「${d.entryTitle}」（${d.change.startTime}）`;
  const fields = (Object.keys(d.change) as Array<keyof SlotFields>).map((k) => FIELD_LABEL[k]).join('、');
  return fields ? `提議改「${d.entryTitle}」嘅${fields}` : `喺「${d.entryTitle}」留言：${d.note}`.slice(0, 200);
}
