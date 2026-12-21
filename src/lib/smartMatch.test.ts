import { describe, expect, it } from 'vitest';
import { matchVendorsForTask, resolveTaskCategory } from './smartMatch';

const v = (id: string, category: string, subcategory: string | null, extra: Record<string, unknown> = {}) => ({
  id, category, subcategory, tags: [] as string[], rating: 4, ...extra,
});

describe('resolveTaskCategory', () => {
  it('maps old flat task keys to current categories', () => {
    expect(resolveTaskCategory('photography')).toEqual({ top: 'photo_video', sub: null });
    expect(resolveTaskCategory('deco')).toEqual({ top: 'floral_deco', sub: null });
    expect(resolveTaskCategory('mua')).toEqual({ top: 'styling', sub: 'bride_mua' });
    expect(resolveTaskCategory('other')).toBeNull();
  });
  it('keeps current keys as they are', () => {
    expect(resolveTaskCategory('venue.banquet_hall')).toEqual({ top: 'venue', sub: 'banquet_hall' });
    expect(resolveTaskCategory('venue')).toEqual({ top: 'venue', sub: null });
  });
});

describe('matchVendorsForTask', () => {
  const vendors = [
    v('hall', 'venue', 'banquet_hall'),
    v('blank', 'venue', null),
    v('chapel', 'venue', 'chapel_registry'),
    v('photo', 'photo_video', 'photographer'),
    v('mua', 'styling', 'mua'),
    v('dress', 'styling', 'bridal_wear'),
  ];

  it('shows exact sub-service first, then same-category vendors with no sub', () => {
    const ids = matchVendorsForTask(vendors, 'venue.banquet_hall', null, null).map((x) => x.id);
    expect(ids).toEqual(['hall', 'blank']);
  });

  it('treats imported "mua" as bride make-up', () => {
    expect(matchVendorsForTask(vendors, 'styling.bride_mua', null, null).map((x) => x.id)).toEqual(['mua']);
  });

  it('matches real vendors for an old "photography" task', () => {
    expect(matchVendorsForTask(vendors, 'photography', null, null).map((x) => x.id)).toEqual(['photo']);
  });

  it('leaves out free-plan vendors', () => {
    const list = [v('a', 'venue', null, { planTier: 'free' }), v('b', 'venue', null)];
    expect(matchVendorsForTask(list, 'venue', null, null).map((x) => x.id)).toEqual(['b']);
  });

  it('ranks by budget fit, then venue tag, then rating', () => {
    const list = [
      v('over', 'photo_video', null, { priceMin: 50000, priceMax: 80000, rating: 5 }),
      v('fit', 'photo_video', null, { priceMin: 10000, priceMax: 20000, rating: 3 }),
      v('noprice', 'photo_video', null, { rating: 5, tags: ['Grand Hall'] }),
      v('noprice2', 'photo_video', null, { rating: 4.5 }),
    ];
    const ids = matchVendorsForTask(list, 'photo_video', 'Grand Hall', 15000).map((x) => x.id);
    expect(ids[0]).toBe('fit');
    expect(ids.indexOf('noprice')).toBeLessThan(ids.indexOf('noprice2'));
  });

  it('returns nothing without a category', () => {
    expect(matchVendorsForTask(vendors, null, null, null)).toEqual([]);
  });
});
