import { describe, expect, it } from 'vitest';
import { isRulesPublicPath, rewriteGcsUrl, rulesPublicUrl } from '../src/storagePublicUrl.pure';

const B = 'demo-bucket.firebasestorage.app';

describe('rulesPublicUrl', () => {
  it('encodes the whole object path', () => {
    expect(rulesPublicUrl(B, 'vendors/v1/portfolio/a b.jpg')).toBe(
      `https://firebasestorage.googleapis.com/v0/b/${B}/o/vendors%2Fv1%2Fportfolio%2Fa%20b.jpg?alt=media`,
    );
  });
});

describe('isRulesPublicPath', () => {
  it('matches only the folders storage.rules makes public', () => {
    expect(isRulesPublicPath('invitation-templates/classic.svg')).toBe(true);
    expect(isRulesPublicPath('vendors/v1/portfolio/01.jpg')).toBe(true);
    expect(isRulesPublicPath('vendors/v1/private/01.jpg')).toBe(false);
    expect(isRulesPublicPath('vendors/v1/portfolio/x/01.jpg')).toBe(false);
    expect(isRulesPublicPath('invitation-templates/x/y.svg')).toBe(false);
    expect(isRulesPublicPath('payment-receipts/u1/r.png')).toBe(false);
  });
});

describe('rewriteGcsUrl', () => {
  it('rewrites public-folder links', () => {
    expect(rewriteGcsUrl(`https://storage.googleapis.com/${B}/invitation-templates/classic.svg`, [B])).toEqual({
      kind: 'rewrite',
      url: rulesPublicUrl(B, 'invitation-templates/classic.svg'),
    });
  });
  it('decodes escaped path segments once', () => {
    expect(rewriteGcsUrl(`https://storage.googleapis.com/${B}/vendors/v1/portfolio/a%20b.jpg`, [B])).toEqual({
      kind: 'rewrite',
      url: rulesPublicUrl(B, 'vendors/v1/portfolio/a b.jpg'),
    });
  });
  it('reports links outside public folders instead of rewriting', () => {
    expect(rewriteGcsUrl(`https://storage.googleapis.com/${B}/payment-receipts/u1/r.png`, [B])).toEqual({
      kind: 'not-public',
      objectPath: 'payment-receipts/u1/r.png',
    });
  });
  it('leaves other hosts and buckets alone', () => {
    expect(rewriteGcsUrl('https://example.com/x.jpg', [B]).kind).toBe('not-gcs');
    expect(rewriteGcsUrl('not a url', [B]).kind).toBe('not-gcs');
    expect(rewriteGcsUrl('https://storage.googleapis.com/other/vendors/v/portfolio/1.jpg', [B]).kind).toBe('other-bucket');
    expect(rewriteGcsUrl(rulesPublicUrl(B, 'vendors/v/portfolio/1.jpg'), [B]).kind).toBe('not-gcs');
  });
});
