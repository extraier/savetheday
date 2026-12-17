import { describe, it, expect } from 'vitest';
import { buildCategories, categoryNameProblem, newCategoryId } from './rundownCategories';

describe('rundown categories', () => {
  it('shows the six built-ins when nothing is saved', () => {
    expect(buildCategories(null).map((c) => c.id)).toEqual([
      'prep', 'travel', 'ceremony', 'reception', 'banquet', 'after',
    ]);
  });
  it('applies renames, adds custom ones in creation order, and keeps orphans visible', () => {
    const a = newCategoryId(1_700_000_000_000, 0.5);
    const b = newCategoryId(1_800_000_000_000, 0);
    const cats = buildCategories({ [b]: '入住', [a]: '彩排', prep: '化妝' }, [{ id: 'e', group: 'zz' }]);
    expect(cats[0]).toMatchObject({ id: 'prep', label: '化妝', renamed: true, custom: false });
    expect(cats.slice(6).map((c) => c.label)).toEqual(['彩排', '入住', '未命名分類']);
  });
  it('refuses empty, long and duplicate names', () => {
    const cats = buildCategories(null);
    expect(categoryNameProblem(' ', cats)).toBeTruthy();
    expect(categoryNameProblem('長'.repeat(21), cats)).toBeTruthy();
    expect(categoryNameProblem('準備 / 化妝', cats)).toBeTruthy();
    expect(categoryNameProblem('準備 / 化妝', cats, 'prep')).toBeNull();
    expect(categoryNameProblem('彩排', cats)).toBeNull();
  });
});
