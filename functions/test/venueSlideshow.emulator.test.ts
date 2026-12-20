/**
 * Venue slideshow link against the Firestore emulator. Skipped unless
 * the emulator is running; never touches the live project.
 *
 *   firebase emulators:exec --only firestore --project demo-savetheday-venue \
 *     "cd functions && npx vitest run --no-coverage test/venueSlideshow.emulator.test.ts"
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

const RUN = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const PROJECT = 'demo-savetheday-venue';
const ownerUid = 'owner';
const eventId = 'demo-wedding';
const base = `artifacts/savetheday-production/users/${ownerUid}`;

type Call = { run: (req: unknown) => Promise<Record<string, unknown>> };

describe.skipIf(!RUN)('venue slideshow on the Firestore emulator', () => {
  let db: Firestore;
  let fns: Record<'setVenueLink' | 'getVenueSlideshow', Call>;

  const link = (uid: string, action: string) =>
    fns.setVenueLink.run({ auth: { uid }, data: { ownerUid, eventId, action } });
  const show = (token: unknown) => fns.getVenueSlideshow.run({ data: { token } });

  beforeAll(async () => {
    const host = process.env.FIRESTORE_EMULATOR_HOST || '';
    if (!host.includes('127.0.0.1') && !host.includes('localhost')) {
      throw new Error(`Refusing to run against ${host}`);
    }
    process.env.GCLOUD_PROJECT = PROJECT;
    if (getApps().length === 0) initializeApp({ projectId: PROJECT });
    db = getFirestore();
    fns = (await import('../src/venueSlideshow')) as unknown as typeof fns;
  });

  beforeEach(async () => {
    await db.recursiveDelete(db.doc(base));
    await db.recursiveDelete(db.collection('artifacts/savetheday-production/venueLinks'));
    await db.doc(`${base}/events/${eventId}`).set({ name: '示範婚禮', coOwners: ['partner'] });
    const photos = db.collection(`${base}/events/${eventId}/photos`);
    await photos.doc('p1').set({ eventId, url: 'https://cdn.savetheday.io/photos/e/g/1.jpg', uploaderName: '示範甲', createdAt: 100 });
    await photos.doc('p2').set({ eventId, url: 'https://cdn.savetheday.io/photos/e/g/2.jpg', uploaderName: '示範乙', createdAt: 200, hidden: true });
    const guests = db.collection(`${base}/events/${eventId}/guests`);
    await guests.doc('g1').set({ eventId, name: '示範丙', phone: '90000000', tableNumber: '3', guestMessage: '百年好合' });
    await guests.doc('g2').set({ eventId, name: '示範丁', guestMessage: '唔好出', guestMessageHidden: true });
  });

  afterAll(async () => {
    await Promise.all(getApps().map(deleteApp));
  });

  it('lets the couple open a link that shows only what is not hidden', async () => {
    const { token } = await link('partner', 'create');
    expect(typeof token).toBe('string');
    const result = await show(token);
    expect(result.title).toBe('示範婚禮');
    const slides = result.slides as Array<Record<string, unknown>>;
    expect(slides.map((s) => s.id).sort()).toEqual(['g1', 'p1']);
    expect(JSON.stringify(slides)).not.toMatch(/90000000|tableNumber/);
  }, 60_000);

  it('refuses anyone who is not the couple', async () => {
    await expect(link('stranger', 'create')).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(fns.setVenueLink.run({ data: { ownerUid, eventId, action: 'create' } }))
      .rejects.toMatchObject({ code: 'unauthenticated' });
  }, 60_000);

  it('kills the link on cancel, and an old link when a new one is made', async () => {
    const { token: first } = await link(ownerUid, 'create');
    const { token: second } = await link(ownerUid, 'create');
    await expect(show(first)).rejects.toMatchObject({ code: 'not-found' });
    await expect(show(second)).resolves.toMatchObject({ ok: true });
    await fns.setVenueLink.run({ auth: { uid: ownerUid }, data: { ownerUid, eventId, action: 'theme', theme: 'pink' } });
    await expect(show(second)).resolves.toMatchObject({ theme: 'pink' });
    await fns.setVenueLink.run({ auth: { uid: ownerUid }, data: { ownerUid, eventId, action: 'theme', theme: 'neon' } });
    await expect(show(second)).resolves.toMatchObject({ theme: 'classic' });
    await link(ownerUid, 'revoke');
    await expect(show(second)).rejects.toMatchObject({ code: 'not-found' });
    await expect(show('x')).rejects.toMatchObject({ code: 'not-found' });
    expect((await db.doc(`${base}/events/${eventId}`).get()).get('venueLinkToken')).toBeUndefined();
  }, 60_000);
});
