/**
 * Phone search and cash 人情 at the check-in desk, against the Firestore
 * emulator. Skipped unless the emulator is running.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

const RUN = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const PROJECT = 'demo-savetheday-desk';
const ownerUid = 'owner';
const eventId = 'demo-wedding';
const base = `artifacts/savetheday-production/users/${ownerUid}`;

type Call = { run: (req: unknown) => Promise<Record<string, unknown>> };

describe.skipIf(!RUN)('check-in desk on the Firestore emulator', () => {
  let db: Firestore;
  let fns: Record<'findGuestsByPhone' | 'recordCashGift', Call>;
  const call = (name: keyof typeof fns, uid: string, data: Record<string, unknown> = {}) =>
    fns[name].run({ auth: { uid }, data: { ownerUid, eventId, ...data } });
  const gift = async (id: string) =>
    (await db.doc(`${base}/events/${eventId}/guestGifts/${id}`).get()).data();

  beforeAll(async () => {
    const host = process.env.FIRESTORE_EMULATOR_HOST || '';
    if (!host.includes('127.0.0.1') && !host.includes('localhost')) {
      throw new Error(`Refusing to run against ${host}`);
    }
    process.env.GCLOUD_PROJECT = PROJECT;
    if (getApps().length === 0) initializeApp({ projectId: PROJECT });
    db = getFirestore();
    fns = (await import('../src/reception')) as unknown as typeof fns;
  });

  beforeEach(async () => {
    await db.recursiveDelete(db.doc(base));
    await db.doc(`${base}/events/${eventId}`).set({ name: '示範婚禮' });
    await db.doc(`${base}/events/${eventId}/guests/a`).set({ guestId: 'code-a', name: '示範嘉賓', phone: '+852 9123 4567' });
    await db.doc(`${base}/events/${eventId}/guests/b`).set({ guestId: 'code-b', name: '另一位', phone: '6000 0000' });
    for (const [uid, perms] of [
      ['scanner', { canScan: true }],
      ['cashier', { canScan: true, canViewGiftAmount: true }],
    ] as const) {
      await db.doc(`${base}/helpers/${uid}`).set({ status: 'active', eventId, perms });
    }
  });

  afterAll(async () => {
    await Promise.all(getApps().map(deleteApp));
  });

  it('finds a guest by phone for a scan helper, returning ids only', async () => {
    const result = await call('findGuestsByPhone', 'scanner', { query: '4567' });
    expect(result).toEqual({ ids: ['a'] });
    await expect(call('findGuestsByPhone', 'stranger', { query: '4567' }))
      .rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('records cash only for the couple or a helper allowed to see amounts', async () => {
    await expect(call('recordCashGift', 'scanner', { guestId: 'a', amountCents: 100000 }))
      .rejects.toMatchObject({ code: 'permission-denied' });
    expect(await gift('a')).toBeUndefined();

    await call('recordCashGift', 'cashier', { guestId: 'a', amountCents: 100000 });
    expect(await gift('a')).toMatchObject({ hasGifted: true, giftAmount: 1000, cashGiftCents: 100000, guestId: 'code-a' });

    // A correction replaces the cash part; an audit row is kept for each.
    await call('recordCashGift', ownerUid, { guestId: 'a', amountCents: 120000 });
    expect(await gift('a')).toMatchObject({ giftAmount: 1200, cashGiftCents: 120000 });
    const audit = await db.collection(`${base}/events/${eventId}/payments`).get();
    expect(audit.docs.map((d) => d.data().amountCents).sort()).toEqual([100000, 120000]);
  });

  it('refuses amounts that are not whole dollars', async () => {
    await expect(call('recordCashGift', ownerUid, { guestId: 'a', amountCents: 1050 }))
      .rejects.toMatchObject({ code: 'invalid-argument' });
  });
});
