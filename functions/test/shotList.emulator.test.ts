/**
 * Shot list callables against the Firestore emulator. Skipped unless
 * the emulator is running; never touches the live project.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

const RUN = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const PROJECT = 'demo-savetheday-shots';
const ownerUid = 'owner';
const eventId = 'demo-wedding';
const base = `artifacts/savetheday-production/users/${ownerUid}`;

type Call = { run: (req: unknown) => Promise<Record<string, unknown>> };
type Fns = Record<'shotListGet' | 'shotListSave' | 'shotListTick' | 'shotListLink', Call>;

describe.skipIf(!RUN)('shot list on the Firestore emulator', () => {
  let db: Firestore;
  let fns: Fns;
  const as = (uid: string | null, name: keyof Fns, data: Record<string, unknown>) =>
    fns[name].run({ ...(uid ? { auth: { uid } } : {}), data: { ownerUid, eventId, ...data } });
  const shared = (name: keyof Fns, token: unknown, data: Record<string, unknown> = {}) =>
    fns[name].run({ data: { token, ...data } });

  beforeAll(async () => {
    const host = process.env.FIRESTORE_EMULATOR_HOST || '';
    if (!host.includes('127.0.0.1') && !host.includes('localhost')) throw new Error(`Refusing to run against ${host}`);
    process.env.GCLOUD_PROJECT = PROJECT;
    if (getApps().length === 0) initializeApp({ projectId: PROJECT });
    db = getFirestore();
    fns = (await import('../src/shotList')) as unknown as Fns;
  });

  beforeEach(async () => {
    await db.recursiveDelete(db.doc(base));
    await db.recursiveDelete(db.collection('artifacts/savetheday-production/shotListLinks'));
    await db.doc(`${base}/events/${eventId}`).set({ name: '示範婚禮', coOwners: ['partner'] });
    await db.doc(`${base}/events/${eventId}/rundown/r1`).set({ title: '敬茶', startTime: '10:30', notes: '私人備註' });
  });

  afterAll(async () => {
    await Promise.all(getApps().map(deleteApp));
  });

  it('lets the couple build the list; the share link can tick but not edit', async () => {
    await as('partner', 'shotListSave', { shots: [{ id: 's1', title: '敬茶', rundownId: 'r1' }, { id: 's2', title: '大合照' }] });
    const { token } = await as(ownerUid, 'shotListLink', { action: 'create' });
    const view = await shared('shotListGet', token);
    expect(view).toMatchObject({ title: '示範婚禮', canEdit: false, linkToken: null });
    expect(view.slots).toEqual([{ id: 'r1', title: '敬茶', startTime: '10:30' }]);
    expect(JSON.stringify(view)).not.toContain('私人備註');

    await shared('shotListTick', token, { id: 's1', done: true });
    await expect(shared('shotListSave', token, { shots: [] })).rejects.toMatchObject({ code: 'unauthenticated' });

    // A later save by the couple keeps the photographer's tick.
    const { shots } = await as(ownerUid, 'shotListSave', { shots: [{ id: 's1', title: '敬茶（男家）', done: false }] });
    expect(shots).toEqual([expect.objectContaining({ id: 's1', title: '敬茶（男家）', done: true })]);
  }, 60_000);

  it('refuses strangers and dead links', async () => {
    await expect(as('stranger', 'shotListGet', {})).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(as(null, 'shotListSave', { shots: [] })).rejects.toMatchObject({ code: 'unauthenticated' });
    const { token: first } = await as(ownerUid, 'shotListLink', { action: 'create' });
    const { token: second } = await as(ownerUid, 'shotListLink', { action: 'create' });
    await expect(shared('shotListGet', first)).rejects.toMatchObject({ code: 'not-found' });
    await expect(shared('shotListGet', second)).resolves.toMatchObject({ ok: true });
    await as(ownerUid, 'shotListLink', { action: 'revoke' });
    await expect(shared('shotListGet', second)).rejects.toMatchObject({ code: 'not-found' });
    await expect(shared('shotListTick', 'x', { id: 's1', done: true })).rejects.toMatchObject({ code: 'not-found' });
  }, 60_000);
});
