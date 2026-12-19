import { describe, expect, it } from 'vitest';
import { bestQuote, compareOffers, fewestPaidFor, formatHkd, hkToday, isCurrent, parseHkd, quote, validOffer } from '../../public/cake-cards/calc.js';
import offers from '../../public/cake-cards/offers.json';

// Made-up offers for the maths only.
const a = { brand: '甲', faceValueCents: 10000, priceCents: 9000, buy: 10, free: 1 };
const b = { brand: '乙', faceValueCents: 10000, priceCents: 8500 };
const tiered = { brand: '丙', faceValueCents: 10000, priceCents: 9000, tiers: [{ minPaid: 30, priceCents: 7500 }] };
const row = { ...a, source: 'https://example.com/offer', verifiedOn: '2027-01-05', endsOn: '2027-02-28' };

describe('cake-card maths (hand-checked)', () => {
  it('counts buy-10-get-1 at and around the threshold', () => {
    expect(quote(a, 9)).toMatchObject({ free: 0, vouchers: 9, payableCents: 81000 });
    expect(quote(a, 10)).toMatchObject({ free: 1, vouchers: 11, payableCents: 90000, valueCents: 110000, savingCents: 20000, averageCents: 8182 });
    expect(quote(a, 21)).toMatchObject({ free: 2, vouchers: 23, payableCents: 189000, averageCents: 8217 });
  });

  it('buys the fewest needed: 23 vouchers takes 21 paid, 22 takes 20', () => {
    expect(fewestPaidFor(a, 23)).toBe(21);
    expect(fewestPaidFor(a, 22)).toBe(20);
    expect(fewestPaidFor(a, 11)).toBe(10);
    expect(fewestPaidFor(b, 23)).toBe(23);
  });

  it('jumps to a tier when it costs less than the bare minimum', () => {
    // 28 at $90 = $2,520; 30 at $75 = $2,250, so buy 30.
    expect(bestQuote(tiered, 28)).toMatchObject({ paid: 30, payableCents: 225000, vouchers: 30 });
    // 20 at $90 = $1,800 beats 30 at $75 = $2,250.
    expect(bestQuote(tiered, 20)).toMatchObject({ paid: 20, payableCents: 180000 });
    expect(bestQuote(a, 0)).toBeNull();
  });

  it('marks the lowest average across brands', () => {
    const rows = compareOffers([a, b], 23);
    expect(rows.map((r) => [r.offer.brand, r.quote.averageCents, r.cheapest])).toEqual([['甲', 8217, true], ['乙', 8500, false]]);
    expect(compareOffers([a], 23)[0].cheapest).toBe(false);
  });
});

describe('offer rows', () => {
  it('shows an offer only with a source, a past check date and an end date not yet passed', () => {
    expect(isCurrent(row, '2027-02-28')).toBe(true);
    expect(isCurrent(row, '2027-03-01')).toBe(false);
    expect(isCurrent(row, '2027-01-04')).toBe(false);
    expect(isCurrent({ ...row, source: 'http://example.com' }, '2027-02-01')).toBe(false);
    expect(isCurrent({ ...row, endsOn: '' }, '2027-02-01')).toBe(false);
    expect(validOffer({ ...a, priceCents: 90.5 })).toBe(false);
    expect(validOffer({ ...b, free: 1 })).toBe(false);
  });

  it('uses Hong Kong dates', () => {
    expect(hkToday(Date.parse('2027-02-28T16:30:00Z'))).toBe('2027-03-01');
    expect(hkToday(Date.parse('2027-02-28T15:30:00Z'))).toBe('2027-02-28');
  });

  it('every seeded offer is complete and verified', () => {
    for (const o of offers.offers) {
      expect(validOffer(o), o.brand).toBe(true);
      expect(o.source).toMatch(/^https:\/\//);
      expect(o.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(o.endsOn >= o.verifiedOn).toBe(true);
    }
  });
});

describe('money text', () => {
  it('formats and parses whole cents', () => {
    expect(formatHkd(189000)).toBe('HK$1,890');
    expect(formatHkd(8217)).toBe('HK$82.17');
    expect(parseHkd('HK$1,234.5')).toBe(123450);
    expect(parseHkd('88')).toBe(8800);
    expect(parseHkd('0')).toBeNull();
    expect(parseHkd('1.234')).toBeNull();
    expect(parseHkd('abc')).toBeNull();
  });
});
