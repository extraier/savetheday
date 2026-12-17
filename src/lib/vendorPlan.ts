/**
 * Merchant plans, client side. Dates and tiers are worked out on the
 * server (functions/src/vendorPlan.pure.ts); keep the limits in step.
 * No planTier on a vendor means plans are switched off: no limits.
 */
export const FREE_PORTFOLIO_LIMIT = 5;
export const PORTFOLIO_MAX = 100;
export const FREE_QUOTES_PER_MONTH = 3;
export const TRIAL_DAYS = 90;
export const TRIAL_ENQUIRIES = 3;

export const PLAN_LABELS: Record<string, string> = {
  free: '基本版',
  pro: 'Pro 認證版',
  premium: 'Premium 版',
};

/** HKD. Never shown in the Android app. */
export const PLAN_PRICES = {
  pro: { 1: 88, 12: 845 },
  premium: { 1: 388, 12: 3725 },
} as const;

export const PLAN_FEATURES = {
  pro: ['作品集最多 100 項', '認證商戶標記', '無限次報價', 'AI 智能配對曝光', '基本成效數據'],
  premium: ['包含 Pro 全部功能', '商戶指南「推薦」優先排序'],
} as const;

/** Most items the editor accepts. Saved items above 5 can always stay. */
export function portfolioLimit(
  vendor: { planTier?: string | null; portfolio?: unknown } | null | undefined,
): number {
  if (vendor?.planTier !== 'free') return PORTFOLIO_MAX;
  const saved = Array.isArray(vendor.portfolio) ? vendor.portfolio.length : 0;
  return Math.max(FREE_PORTFOLIO_LIMIT, saved);
}

/** Last full day covered, in Hong Kong time. */
export function lastDay(until: number): string {
  return new Intl.DateTimeFormat('zh-HK', {
    timeZone: 'Asia/Hong_Kong',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(until - 1);
}

export function daysLeft(until: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((until - now) / (24 * 60 * 60 * 1000)));
}

/** 基本版 quotes already sent this month, in Hong Kong time. */
export function quotesUsed(plan: { quotes?: { month?: string; count?: number } } | null, now = Date.now()): number {
  const month = new Date(now + 8 * 60 * 60 * 1000).toISOString().slice(0, 7);
  return plan?.quotes?.month === month ? plan.quotes.count || 0 : 0;
}
