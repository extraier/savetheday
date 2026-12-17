import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  FREE_PORTFOLIO_LIMIT,
  FREE_QUOTES_PER_MONTH,
  PLAN_PRICES,
  PORTFOLIO_MAX,
  TRIAL_DAYS,
  TRIAL_ENQUIRIES,
} from './vendorPlan';

const html = readFileSync('public/for-vendors/index.html', 'utf8');

describe('/for-vendors guide', () => {
  it('states the same prices and limits as the product', () => {
    const expected = [
      `每月 $${PLAN_PRICES.pro[1]}`,
      `每年 $${PLAN_PRICES.pro[12]}`,
      `${FREE_PORTFOLIO_LIMIT} 項`,
      `最多 ${PORTFOLIO_MAX} 項`,
      `每月 ${FREE_QUOTES_PER_MONTH} 次`,
      `最少 ${TRIAL_DAYS} 日`,
      `最少 ${TRIAL_ENQUIRIES} 個新人查詢`,
    ];
    for (const text of expected) expect(html).toContain(text);
  });

  it('has a server rewrite, and every local file it uses exists', () => {
    const { rewrites } = JSON.parse(readFileSync('vercel.json', 'utf8'));
    expect(rewrites[0]).toEqual({
      source: '/for-vendors',
      destination: '/for-vendors/index.html',
    });
    const files = readdirSync('public/for-vendors');
    for (const [, file] of html.matchAll(/\/for-vendors\/([\w.-]+)/g)) {
      expect(files).toContain(file);
    }
  });
});

it('every invitation template is a complete SVG', () => {
  for (const file of readdirSync('public/templates')) {
    const svg = readFileSync(`public/templates/${file}`, 'utf8').trim();
    expect(svg.startsWith('<svg'), file).toBe(true);
    expect(svg.endsWith('</svg>'), file).toBe(true);
  }
});
