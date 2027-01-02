/**
 * Rundown share callables against the Firestore emulator. Skipped unless
 * the emulator is running; never touches the live project.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

const RUN = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const PROJECT = 'demo-savetheday-rundown-share';
const ownerUid = 'owner';
const eventId = 'demo-wedding';
const app = 'artifacts/savetheday-production';
const event = `${app}/users/${ownerUid}/events/${eventId}`;

type Call = { run: (req: unknown) => Promise<Record<string, any>> };
type Fns = Record<'rundownShareView' | 'rundownShareSuggest' | 'rundownShareGet' | 'rundownShareLink' | 'rundownShareDecide', Call>;

describe.skipIf(!RUN)('rundown share on the Firestore emulator', () => {
  let db: Firestore;
  let fns: Fns;
  const as = (uid: string | null, name: keyof Fns, data: Record<string, unknown> = {}) =>
    fns[name].run({ ...(uid ? { auth: { uid } } : {}), data: { ownerUid, eventId, ...data } });
  const holder = (name: keyof Fns, token: unknown, data: Record<string, unknown> = {}) => fns[name].run({ data: { token, ...data } });
  const newLink = async (name = '攝影師', showNotes = false) => {
    const { links } = await as(ownerUid, 'rundownShareLink', { action: 'create', name, showNotes });
    return links.at(-1);
  };
  const entry = async (id = 'r1') => (await db.doc(`${event}/rundown/${id}`).get()).data();

  beforeAll(async () => {
    const host = process.env.FIRESTORE_EMULATOR_HOST || '';
    if (!host.includes('127.0.0.1') && !host.includes('localhost')) throw new Error(`Refusing to run against ${host}`);
    process.env.GCLOUD_PROJECT = PROJECT;
    if (getApps().length === 0) initializeApp({ projectId: PROJECT });
    db = getFirestore();
    fns = (await import('../src/rundownShare')) as unknown as Fns;
  });

  beforeEach(async () => {
    for (const uid of [ownerUid, 'partner']) await db.recursiveDelete(db.doc(`${app}/users/${uid}`));
    await db.recursiveDelete(db.collection(`${app}/rundownShareLinks`));
    await db.doc(event).set({ name: '示範婚禮', date: '2027-10-10', coOwners: ['partner'] });
    await db.doc(`${event}/rundown/r1`).set({ title: '敬茶', startTime: '10:30', durationMin: 30, location: '女家', notes: '私人備註', assignedHelpers: [{ name: '姊妹' }] });
  });
  afterAll(async () => { await Promise.all(getApps().map(deleteApp)); });

  it('changes nothing until the couple approves, and rings both of their bells', async () => {
    const link = await newLink();
    const view = await holder('rundownShareView', link.token);
    expect(view).toMatchObject({ title: '示範婚禮', name: '攝影師' });
    expect(JSON.stringify(view)).not.toMatch(/私人備註|姊妹|owner/);

    const { suggestions } = await holder('rundownShareSuggest', link.token, { from: '阿明', entryId: 'r1', change: { startTime: '11:00' } });
    expect(suggestions[0]).toMatchObject({ status: 'pending' });
    expect(await entry()).toMatchObject({ startTime: '10:30' });
    for (const uid of [ownerUid, 'partner']) {
      const bell = await db.collection(`${app}/users/${uid}/notifications`).get();
      expect(bell.docs.map((d) => d.get('type'))).toEqual(['rundown-suggestion']);
    }

    await as('partner', 'rundownShareDecide', { id: suggestions[0].id, approve: true });
    expect(await entry()).toMatchObject({ startTime: '11:00', durationMin: 30, notes: '私人備註', assignedHelpers: [{ name: '姊妹' }] });
    expect((await holder('rundownShareView', link.token)).suggestions[0]).toMatchObject({ status: 'approved' });
  }, 60_000);

  it('asks again when the couple edited the item in between', async () => {
    const link = await newLink();
    const { suggestions: [s] } = await holder('rundownShareSuggest', link.token, { from: 'a', entryId: 'r1', change: { startTime: '11:00' } });
    await db.doc(`${event}/rundown/r1`).update({ startTime: '10:45' });
    expect(await as(ownerUid, 'rundownShareDecide', { id: s.id, approve: true })).toMatchObject({ conflict: true });
    expect(await entry()).toMatchObject({ startTime: '10:45' });
    await as(ownerUid, 'rundownShareDecide', { id: s.id, approve: true, force: true });
    expect(await entry()).toMatchObject({ startTime: '11:00' });
  }, 60_000);

  it('adds a suggested item once, and declining changes nothing', async () => {
    const link = await newLink();
    await holder('rundownShareSuggest', link.token, { from: 'a', change: { title: '戶外影相', startTime: '16:00' } });
    const { suggestions } = await holder('rundownShareSuggest', link.token, { from: 'a', entryId: 'r1', change: { title: '斟茶' } });
    await as(ownerUid, 'rundownShareDecide', { id: suggestions[0].id, approve: true });
    await as('partner', 'rundownShareDecide', { id: suggestions[0].id, approve: true });
    await as(ownerUid, 'rundownShareDecide', { id: suggestions[1].id, approve: false });
    const all = await db.collection(`${event}/rundown`).get();
    expect(all.docs.map((d) => d.get('title')).sort()).toEqual(['戶外影相', '敬茶'].sort());
  }, 60_000);

  it('keeps each link to itself and kills a cancelled one', async () => {
    const photo = await newLink('攝影師');
    const makeup = await newLink('化妝師', true);
    await holder('rundownShareSuggest', photo.token, { from: 'a', entryId: 'r1', note: '早啲到' });
    const other = await holder('rundownShareView', makeup.token);
    expect(other.suggestions).toEqual([]);
    expect(other.slots[0].notes).toBe('私人備註');
    await as(ownerUid, 'rundownShareLink', { action: 'revoke', linkId: photo.id });
    for (const name of ['rundownShareView', 'rundownShareSuggest'] as const) {
      await expect(holder(name, photo.token, { from: 'a', entryId: 'r1', note: 'x' })).rejects.toMatchObject({ code: 'not-found' });
    }
    await expect(holder('rundownShareView', makeup.token)).resolves.toMatchObject({ ok: true });
  }, 60_000);

  it('refuses strangers, and link holders cannot act as the couple', async () => {
    const link = await newLink();
    const { suggestions: [s] } = await holder('rundownShareSuggest', link.token, { from: 'a', entryId: 'r1', note: 'x' });
    await expect(as('stranger', 'rundownShareGet')).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(as('stranger', 'rundownShareDecide', { id: s.id, approve: true })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(as(null, 'rundownShareDecide', { id: s.id, approve: true, token: link.token })).rejects.toMatchObject({ code: 'unauthenticated' });
    await expect(as(null, 'rundownShareLink', { action: 'create', name: 'x' })).rejects.toMatchObject({ code: 'unauthenticated' });
    await expect(holder('rundownShareView', 'x')).rejects.toMatchObject({ code: 'not-found' });
    await expect(holder('rundownShareView', 'a'.repeat(32))).rejects.toMatchObject({ code: 'not-found' });
  }, 60_000);

  it('stops a link from flooding the couple', async () => {
    const link = await newLink();
    for (let i = 0; i < 30; i += 1) await holder('rundownShareSuggest', link.token, { from: 'a', entryId: 'r1', note: `n${i}` });
    await expect(holder('rundownShareSuggest', link.token, { from: 'a', entryId: 'r1', note: 'more' })).rejects.toMatchObject({ code: 'resource-exhausted' });
  }, 60_000);
});
