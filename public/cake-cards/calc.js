// Cake-card (餅卡) maths for the public calculator. Plain ES module with
// no imports so the static page loads it directly and vitest tests it.
// All money is integer cents (HKD).

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isCents = (n) => Number.isInteger(n) && n > 0 && n <= 100_000_000;
const isCount = (n) => Number.isInteger(n) && n >= 0 && n <= 10_000;

/** Today's date in Hong Kong as YYYY-MM-DD. */
export function hkToday(now = Date.now()) {
  return new Date(now + 8 * 3_600_000).toISOString().slice(0, 10);
}

/** True when an offer row has every field the page relies on. */
export function validOffer(o) {
  if (!o || typeof o !== 'object') return false;
  if (typeof o.brand !== 'string' || !o.brand.trim()) return false;
  if (!isCents(o.faceValueCents) || !isCents(o.priceCents)) return false;
  if (!isCount(o.buy ?? 0) || !isCount(o.free ?? 0)) return false;
  if ((o.free ?? 0) > 0 && !(o.buy > 0)) return false;
  if (o.tiers !== undefined) {
    if (!Array.isArray(o.tiers)) return false;
    for (const t of o.tiers) if (!t || !(t.minPaid > 0) || !isCount(t.minPaid) || !isCents(t.priceCents)) return false;
  }
  return true;
}

/**
 * A seeded offer shows only with a source link, a last-verified date that
 * is not in the future, and an end date that has not passed (the end date
 * itself still counts).
 */
export function isCurrent(o, today) {
  return validOffer(o)
    && typeof o.source === 'string' && o.source.startsWith('https://')
    && DATE.test(o.verifiedOn ?? '') && DATE.test(o.endsOn ?? '')
    && o.verifiedOn <= today && today <= o.endsOn;
}

/** Price per paid voucher, using the best tier reached by this many paid. */
export function unitPrice(o, paid) {
  let price = o.priceCents;
  for (const t of o.tiers ?? []) if (paid >= t.minPaid && t.priceCents < price) price = t.priceCents;
  return price;
}

/** Buy `paid` vouchers: free ones, total vouchers, payable, value, average. */
export function quote(o, paid) {
  const free = o.buy > 0 && o.free > 0 ? Math.floor(paid / o.buy) * o.free : 0;
  const vouchers = paid + free;
  const payableCents = paid * unitPrice(o, paid);
  const valueCents = vouchers * o.faceValueCents;
  return {
    paid,
    free,
    vouchers,
    payableCents,
    valueCents,
    savingCents: valueCents - payableCents,
    averageCents: vouchers > 0 ? Math.round(payableCents / vouchers) : 0,
  };
}

/** Fewest paid vouchers that give at least `need` vouchers in hand. */
export function fewestPaidFor(o, need) {
  let lo = 0;
  let hi = need;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (quote(o, mid).vouchers >= need) hi = mid; else lo = mid + 1;
  }
  return lo;
}

/**
 * Cheapest way to end up with at least `need` vouchers. Buying up to a
 * tier threshold can cost less than buying the bare minimum, so each
 * higher threshold is tried too; ties keep the smaller purchase.
 */
export function bestQuote(o, need) {
  if (!(need > 0)) return null;
  let best = quote(o, fewestPaidFor(o, need));
  for (const t of o.tiers ?? []) {
    if (t.minPaid > best.paid) {
      const q = quote(o, t.minPaid);
      if (q.payableCents < best.payableCents) best = q;
    }
  }
  return best;
}

/** Quote every offer for `need` and mark the lowest average per voucher. */
export function compareOffers(offers, need) {
  const rows = offers.map((offer) => ({ offer, quote: bestQuote(offer, need) })).filter((r) => r.quote);
  const low = Math.min(...rows.map((r) => r.quote.averageCents));
  return rows.map((r) => ({ ...r, cheapest: rows.length > 1 && r.quote.averageCents === low }));
}

/** HK$1,234 or HK$1,234.50. */
export function formatHkd(cents) {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toLocaleString('en-US');
  const rest = abs % 100;
  return `${sign}HK$${dollars}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

/** Whole-dollar or two-decimal text from a form field into cents; null if invalid. */
export function parseHkd(text) {
  const t = String(text ?? '').replace(/[,\s]|HK\$|\$/gi, '');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return null;
  const [d, c = ''] = t.split('.');
  const cents = Number(d) * 100 + Number(c.padEnd(2, '0'));
  return cents > 0 ? cents : null;
}
