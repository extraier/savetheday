import { describe, expect, it } from 'vitest';
import { isOwnUploadUrl } from '../src/unlocks.pure';

const url = (path: string) =>
  `https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/${encodeURIComponent(path)}?alt=media&token=t`;

describe('isOwnUploadUrl', () => {
  it('accepts a real download URL in the caller folder (path is URL-encoded)', () => {
    expect(isOwnUploadUrl(url('social-proofs/u1/1700-ab.png'), 'social-proofs', 'u1')).toBe(true);
    expect(isOwnUploadUrl(url('payment-receipts/u1/1700-r.jpg'), 'payment-receipts', 'u1')).toBe(true);
  });

  it("refuses another user's folder, another folder, nesting and other hosts", () => {
    expect(isOwnUploadUrl(url('social-proofs/u2/a.png'), 'social-proofs', 'u1')).toBe(false);
    expect(isOwnUploadUrl(url('payment-receipts/u1/a.png'), 'social-proofs', 'u1')).toBe(false);
    expect(isOwnUploadUrl(url('social-proofs/u1/x/a.png'), 'social-proofs', 'u1')).toBe(false);
    expect(isOwnUploadUrl(url('social-proofs/u1/../u2/a.png'), 'social-proofs', 'u1')).toBe(false);
    expect(isOwnUploadUrl('https://evil.example/social-proofs/u1/a.png', 'social-proofs', 'u1')).toBe(false);
    expect(isOwnUploadUrl('http://firebasestorage.googleapis.com/v0/b/b/o/social-proofs%2Fu1%2Fa.png', 'social-proofs', 'u1')).toBe(false);
    expect(isOwnUploadUrl(undefined, 'social-proofs', 'u1')).toBe(false);
  });
});
