/**
 * Guest photo retention — pure planning logic (no Firebase).
 *
 * Rule (approved by the product owner, Dec 2026):
 *   - Guest photos are deleted 24 months after the wedding date.
 *   - The couple can extend once, for free, by 12 months.
 *   - Weddings with the permanent-archive unlock are never deleted.
 *   - The couple is emailed 30 days and 7 days before deletion.
 *     Deletion never happens before both notices have gone out:
 *     it waits at least 30 days after the first notice and 7 days
 *     after the second, even if the 24 months passed long ago
 *     (e.g. weddings that were already old when this shipped).
 *   - Extending clears the notices, so the new date gets its own.
 *
 * Only guest/helper uploads (events/{e}/photos) are in scope. The
 * couple's own media (cover, stories, albums, music) is untouched.
 */

export const RETENTION_MONTHS = 24;
export const EXTENSION_MONTHS = 12;
export const FIRST_NOTICE_DAYS = 30;
export const SECOND_NOTICE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;
// Wedding dates are calendar dates in Hong Kong (UTC+8, no DST).
const HKT_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Server-only state, stored at events/{e}/privateUsage/photoRetention. */
export interface RetentionState {
  extendedAt?: number | null;
  firstNoticeAt?: number | null;
  secondNoticeAt?: number | null;
  deletedAt?: number | null;
}

export type RetentionAction =
  | 'none'
  | 'send-first-notice'
  | 'send-second-notice'
  | 'delete';

export interface RetentionPlan {
  status: 'no-date' | 'exempt' | 'deleted' | 'kept' | 'notice' | 'due';
  action: RetentionAction;
  /** 24 (or 36) months after the wedding, in ms. null without a date. */
  scheduledDeleteMs: number | null;
  /** Earliest moment deletion may actually run, honouring the notices. */
  effectiveDeleteMs: number | null;
  extended: boolean;
  canExtend: boolean;
}

/** Parse 'YYYY-MM-DD' (optionally followed by a time) as HKT midnight. */
export function parseWeddingDateMs(date: unknown): number | null {
  if (typeof date !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const utc = Date.UTC(y, mo - 1, d);
  const check = new Date(utc);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return utc - HKT_OFFSET_MS;
}

/** Add calendar months in HKT, clamping to the month's last day (31 Jan + 1 = 28/29 Feb). */
export function addMonthsHkt(ms: number, months: number): number {
  const local = ms + HKT_OFFSET_MS;
  const timeOfDay = ((local % DAY_MS) + DAY_MS) % DAY_MS;
  const day = new Date(local - timeOfDay);
  const y = day.getUTCFullYear();
  const mo = day.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  return Date.UTC(y, mo, Math.min(day.getUTCDate(), lastDay)) + timeOfDay - HKT_OFFSET_MS;
}

const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;

export function planRetention(input: {
  weddingDate: unknown;
  lifetime: boolean;
  state: RetentionState | null | undefined;
  now: number;
}): RetentionPlan {
  const state = input.state || {};
  const extended = num(state.extendedAt) !== null;
  const base = {
    extended,
    canExtend: false,
    scheduledDeleteMs: null as number | null,
    effectiveDeleteMs: null as number | null,
  };

  if (num(state.deletedAt) !== null) return { ...base, status: 'deleted', action: 'none' };
  if (input.lifetime) return { ...base, status: 'exempt', action: 'none' };

  const weddingMs = parseWeddingDateMs(input.weddingDate);
  if (weddingMs === null) return { ...base, status: 'no-date', action: 'none' };

  const scheduled = addMonthsHkt(
    weddingMs,
    RETENTION_MONTHS + (extended ? EXTENSION_MONTHS : 0),
  );
  const first = num(state.firstNoticeAt);
  const second = num(state.secondNoticeAt);
  let effective = scheduled;
  if (first !== null) effective = Math.max(effective, first + FIRST_NOTICE_DAYS * DAY_MS);
  if (second !== null) effective = Math.max(effective, second + SECOND_NOTICE_DAYS * DAY_MS);

  const plan = {
    ...base,
    scheduledDeleteMs: scheduled,
    effectiveDeleteMs: effective,
    canExtend: !extended,
  };
  const now = input.now;

  if (first === null) {
    return now >= scheduled - FIRST_NOTICE_DAYS * DAY_MS
      ? { ...plan, status: 'notice', action: 'send-first-notice' }
      : { ...plan, status: 'kept', action: 'none' };
  }
  if (second === null) {
    return now >= effective - SECOND_NOTICE_DAYS * DAY_MS
      ? { ...plan, status: 'notice', action: 'send-second-notice' }
      : { ...plan, status: 'notice', action: 'none' };
  }
  return now >= effective
    ? { ...plan, status: 'due', action: 'delete' }
    : { ...plan, status: 'notice', action: 'none' };
}

/** Whole days left until `deleteMs`, never negative. */
export function daysLeft(deleteMs: number, now: number): number {
  return Math.max(0, Math.ceil((deleteMs - now) / DAY_MS));
}

/** 'YYYY-MM-DD' in HKT, for email copy. */
export function hktDateLabel(ms: number): string {
  return new Date(ms + HKT_OFFSET_MS).toISOString().slice(0, 10);
}

export function retentionEmail(kind: 'first' | 'second', input: {
  eventName: string;
  deleteMs: number;
  now: number;
  canExtend: boolean;
  appUrl: string;
}): { subject: string; text: string } {
  const days = daysLeft(input.deleteMs, input.now);
  const date = hktDateLabel(input.deleteMs);
  const subject = kind === 'first'
    ? `「${input.eventName}」賓客相片將於 ${date} 刪除`
    : `提提你：「${input.eventName}」賓客相片 ${days} 日後刪除`;
  const lines = [
    `你好，`,
    ``,
    `「${input.eventName}」嘅賓客相片會喺 ${date}（大約 ${days} 日後）自動刪除。刪除之後無法還原。`,
    ``,
    `請喺呢個日子之前登入 Save the Day，下載你想保留嘅相片：${input.appUrl}`,
    ``,
    input.canExtend
      ? `如果需要多啲時間，可以喺 app 入面免費延長保存 12 個月（只限一次）。想永久保存，可以購買「永久存檔」。`
      : `想永久保存，可以喺 app 入面購買「永久存檔」。`,
    ``,
    `新人自己上載嘅婚紗相、故事、相簿同音樂唔會受影響。`,
    ``,
    `有問題可以直接回覆呢封電郵。`,
    `Save the Day`,
  ];
  return { subject, text: lines.join('\n') };
}
