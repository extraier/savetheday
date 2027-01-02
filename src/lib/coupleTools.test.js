import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import almanac from '../../public/lucky-date/almanac.json';
import { addDays, animalOfYear, dayInfo, goodDays, lunarText, noticeWindow } from '../../public/lucky-date/calc.js';
import { SAYINGS, SCENES, search } from '../../public/blessings/data.js';
import { GAMES, PLACES, draw, filterGames } from '../../public/groom-games/data.js';

describe('/lucky-date', () => {
  it('has one row for every day of 2027 and 2028', () => {
    expect(almanac.days).toHaveLength(365 + 366);
    expect(dayInfo(almanac, '2028-12-31')).not.toBeNull();
    expect(dayInfo(almanac, '2029-01-01')).toBeNull();
    expect(dayInfo(almanac, '2026-12-31')).toBeNull();
  });

  it('agrees with known festivals', () => {
    expect(dayInfo(almanac, '2027-02-06').lunar).toBe('農曆正月初一');
    expect(dayInfo(almanac, '2027-06-09').lunar).toBe('農曆五月初五');
    expect(dayInfo(almanac, '2027-09-15').lunar).toBe('農曆八月十五');
    expect(lunarText(-5, 20)).toBe('農曆閏五月二十');
    expect(lunarText(12, 29)).toBe('農曆十二月廿九');
  });

  it('pairs each day with the opposite animal', () => {
    // 辰 (dragon) day clashes with the dog.
    expect(dayInfo(almanac, '2027-01-01')).toMatchObject({ stemBranch: '庚辰', clash: 10 });
  });

  it('leaves out clashes, past days and weekdays when asked', () => {
    const all = goodDays(almanac, '2027-03');
    expect(all.length).toBeGreaterThan(0);
    const avoid = all[0].clash;
    expect(goodDays(almanac, '2027-03', { avoid: [avoid] }).some((d) => d.clash === avoid)).toBe(false);
    expect(goodDays(almanac, '2027-03', { from: '2027-03-15' }).every((d) => d.day >= '2027-03-15')).toBe(true);
    for (const d of goodDays(almanac, '2027-03', { restOnly: true })) expect(d.weekday === 0 || d.weekday === 6 || d.holiday).toBeTruthy();
  });

  it('works out the animal of a birth year', () => {
    expect(animalOfYear(1995)).toBe(11);
    expect(animalOfYear(2027)).toBe(7);
    expect(animalOfYear(NaN)).toBeNull();
  });

  it('leaves 15 clear days and never starts before 3 months', () => {
    expect(noticeWindow('2027-06-20')).toEqual({ first: '2027-03-20', last: '2027-06-04' });
    expect(addDays('2027-06-04', 16)).toBe('2027-06-20');
    expect(noticeWindow('2027-05-31').first).toBe('2027-03-03');
    expect(noticeWindow('2027-01-10').first).toBe('2026-10-10');
  });
});

describe('/blessings', () => {
  it('has sayings for every occasion and no repeats inside one', () => {
    for (const [id] of SCENES) {
      expect(SAYINGS[id].length, id).toBeGreaterThan(4);
      expect(new Set(SAYINGS[id]).size).toBe(SAYINGS[id].length);
    }
    expect(Object.keys(SAYINGS)).toHaveLength(SCENES.length);
  });
  it('searches', () => {
    expect(search('all', '健康').length).toBeGreaterThan(3);
    expect(search('card', '沒有呢句')).toEqual([]);
  });
});

describe('/groom-games', () => {
  it('has complete, uniquely named games', () => {
    expect(new Set(GAMES.map((g) => g.name)).size).toBe(GAMES.length);
    for (const g of GAMES) {
      expect(g.steps.length, g.name).toBeGreaterThan(1);
      expect([1, 2, 3]).toContain(g.level);
      for (const place of g.where) expect(PLACES, g.name).toHaveProperty(place);
    }
  });
  it('filters by place, level and number of men', () => {
    for (const g of filterGames({ place: 'out', level: 1, men: 2 })) {
      expect(g.where).toContain('out');
      expect(g.level).toBe(1);
      expect(g.men).toBeLessThanOrEqual(2);
    }
  });
  it('draws different games and never the emergency exit', () => {
    const plan = draw(GAMES, 6);
    expect(new Set(plan).size).toBe(6);
    expect(draw(GAMES, 999).some((g) => g.name === '即刻放行')).toBe(false);
  });
});

it.each(['lucky-date', 'blessings', 'groom-games'])('/%s has a route, and every local file it uses exists', (slug) => {
  const { rewrites } = JSON.parse(readFileSync('vercel.json', 'utf8'));
  const index = rewrites.findIndex((r) => r.source === `/${slug}`);
  expect(rewrites[index].destination).toBe(`/${slug}/index.html`);
  expect(index).toBeLessThan(rewrites.length - 1);
  const html = readFileSync(`public/${slug}/index.html`, 'utf8');
  for (const [, file] of html.matchAll(/(?:href|src|content)="(?:https:\/\/savetheday\.io)?(\/[\w/-]+\.\w+)"/g)) expect(existsSync(`public${file}`), file).toBe(true);
});
