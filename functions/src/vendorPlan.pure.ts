/**
 * Merchant plans: 基本版 / Pro / Premium. Pure date and tier rules; the
 * Firestore side is in vendorPlan.ts.
 *
 * Every claimed merchant gets Pro free, counted from the claim date or the
 * launch date, whichever is later. The trial ends after 90 days and three
 * couples' enquiries, so a merchant sees results before paying. Payments
 * are recorded by an admin. With nothing left, the merchant is on 基本版.
 */
export type Tier = 'free' | 'pro' | 'premium';
export type PaidTier = Exclude<Tier, 'free'>;

export interface Payment {
  id: string;
  tier: PaidTier;
  months: number;
  /** HKD actually received. 0 records a free extension. */
  amount: number;
  /** Start of the day the money arrived, in millis (HKT). */
  receivedAt: number;
  recordedAt: number;
  recordedBy: string;
  note?: string;
  voided?: boolean;
}

interface Segment {
  tier: PaidTier;
  from: number;
  until: number;
}

export interface PlanView {
  tier: Tier;
  status: 'trial' | 'paid' | 'free';
  /** When the current tier ends. Null on 基本版, or when no date is set yet. */
  until: number | null;
  /** When the merchant drops to 基本版, after anything already paid for. Null as above. */
  coveredUntil: number | null;
  /** Null while the trial still waits for enquiries. */
  trialEndsAt: number | null;
}

export const DAY_MS = 24 * 60 * 60 * 1000;
export const TRIAL_DAYS = 90;
export const REMIND_DAYS = 14;
export const TRIAL_ENQUIRIES = 3;
export const FREE_QUOTES_PER_MONTH = 3;
export const FREE_PORTFOLIO_LIMIT = 5;
/** Safety cap for paid plans; every couple downloads these lists. */
export const PORTFOLIO_MAX = 100;

const HKT_MS = 8 * 60 * 60 * 1000;

/** Add calendar months in Hong Kong time; 31 Jan + 1 month is 28/29 Feb. */
export function addMonths(ms: number, months: number): number {
  const d = new Date(ms + HKT_MS);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.getTime() - HKT_MS;
}

/** 'YYYY-MM-DD' → start of that day in Hong Kong, or null. */
export function parseDay(day: unknown): number | null {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const ms = Date.parse(`${day}T00:00:00+08:00`);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + HKT_MS).toISOString().slice(0, 10) === day ? ms : null;
}

/**
 * Pro starts after whatever the merchant already has, the trial included.
 * Premium starts at once, and Pro time it overlaps is moved to after it,
 * so an upgrade never loses days already paid for. While the trial has no
 * end date, Pro is left out: it starts when the trial ends.
 */
export function paidSegments(payments: Payment[], trialEndsAt: number | null): Segment[] {
  const trialUntil = trialEndsAt ?? Infinity;
  let segments: Segment[] = [];
  payments
    .filter((p) => !p.voided)
    .sort((a, b) => a.recordedAt - b.recordedAt)
    .forEach((p) => {
      const ends = (tier?: PaidTier) =>
        segments.filter((s) => !tier || s.tier === tier).map((s) => s.until);
      if (p.tier === 'pro') {
        const from = Math.max(p.receivedAt, trialUntil, ...ends());
        if (from === Infinity) return;
        segments.push({ tier: 'pro', from, until: addMonths(from, p.months) });
        return;
      }
      const from = Math.max(p.receivedAt, ...ends('premium'));
      const until = addMonths(from, p.months);
      const next: Segment[] = [];
      const moved: Segment[] = [];
      segments.forEach((s) => {
        if (s.until <= from || s.tier === 'premium') next.push(s);
        else {
          if (s.from < from) next.push({ ...s, until: from });
          moved.push({ ...s, from: Math.max(s.from, from) });
        }
      });
      next.push({ tier: 'premium', from, until });
      let cursor = until;
      moved
        .sort((a, b) => a.from - b.from)
        .forEach((s) => {
          const start = Math.max(s.from, cursor);
          cursor = start + (s.until - s.from);
          next.push({ ...s, from: start, until: cursor });
        });
      segments = next;
    });
  return segments.sort((a, b) => a.from - b.from);
}

export function trialStart(claimedAt: number, launchedAt: number): number {
  return Math.max(claimedAt, launchedAt);
}

/** The first enquiries of the trial, oldest first. Seen ones are kept even if the chat is deleted. */
export function trialEnquiries(seen: number[], found: number[], start: number): number[] {
  return [...new Set([...seen, ...found])]
    .filter((t) => t >= start)
    .sort((a, b) => a - b)
    .slice(0, TRIAL_ENQUIRIES);
}

/** Null until there are enough enquiries. The last one always leaves time for the reminder. */
export function trialEnd(start: number, enquiries: number[]): number | null {
  if (enquiries.length < TRIAL_ENQUIRIES) return null;
  return Math.max(
    start + TRIAL_DAYS * DAY_MS,
    enquiries[TRIAL_ENQUIRIES - 1] + REMIND_DAYS * DAY_MS,
  );
}

export function resolvePlan(payments: Payment[], trialEndsAt: number | null, now: number): PlanView {
  const trialUntil = trialEndsAt ?? Infinity;
  const segments = paidSegments(payments, trialEndsAt);
  const trial: Segment = { tier: 'pro', from: -Infinity, until: trialUntil };
  const at = (t: number) =>
    segments.find((s) => s.from <= t && t < s.until) || (t < trialUntil ? trial : undefined);
  const current = at(now);
  if (!current) return { tier: 'free', status: 'free', until: null, coveredUntil: null, trialEndsAt };
  const nextStart = (t: number) =>
    Math.min(Infinity, ...segments.map((s) => s.from).filter((f) => f > t));

  let until: number | null = null;
  let t = now;
  for (let s = at(t); s; s = at(t)) {
    // A paid plan can begin in the middle of the trial.
    const end = s === trial ? Math.min(s.until, nextStart(t)) : s.until;
    if (until === null && at(end)?.tier !== current.tier) until = end;
    t = end;
  }
  const known = (ms: number | null) => (ms === Infinity ? null : ms);
  return {
    tier: current.tier,
    status: current === trial ? 'trial' : 'paid',
    until: known(until),
    coveredUntil: known(t),
    trialEndsAt,
  };
}

/** Remind once per end date, in the last 14 days. */
export function reminderDue(view: PlanView, remindedFor: unknown, now: number): boolean {
  return (
    view.coveredUntil !== null &&
    view.coveredUntil - now <= REMIND_DAYS * DAY_MS &&
    remindedFor !== view.coveredUntil
  );
}

/** Error text when a 基本版 merchant adds past the limit; else null. */
export function portfolioLimitError(planTier: unknown, current: number, next: number): string | null {
  if (next <= current) return null; // Removing or reordering is always fine.
  if (planTier === 'free' && next > FREE_PORTFOLIO_LIMIT) {
    return `基本版作品集最多 ${FREE_PORTFOLIO_LIMIT} 項，現有作品會保留。`;
  }
  return next > PORTFOLIO_MAX ? `作品集最多 ${PORTFOLIO_MAX} 張圖片。` : null;
}

export interface QuoteCount {
  /** 'YYYY-MM' in Hong Kong. */
  month: string;
  count: number;
}

/** The count after one more 基本版 quote, or null when this month is used up. */
export function nextFreeQuote(used: unknown, now: number): QuoteCount | null {
  const month = new Date(now + HKT_MS).toISOString().slice(0, 7);
  const before = used as Partial<QuoteCount> | undefined;
  const count = before?.month === month && typeof before.count === 'number' ? before.count : 0;
  return count < FREE_QUOTES_PER_MONTH ? { month, count: count + 1 } : null;
}
