/**
 * One-click sending against the Firestore emulator. The mail provider
 * is replaced, so no email leaves. Skipped unless the emulator runs.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';

type Mail = { to: string; subject: string; html: string; attachments: { filename: string }[] };
const send = vi.hoisted(() => vi.fn());
const qr = vi.hoisted(() => vi.fn(async () => Buffer.from('png')));
vi.mock('../src/sendgridMailer', async (original) => ({
  ...(await original<typeof import('../src/sendgridMailer')>()),
  sendViaSendgrid: send,
}));
vi.mock('qrcode', () => ({ toBuffer: qr }));

const RUN = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const PROJECT = 'demo-savetheday-mailing';
const ownerUid = 'owner';
const eventId = 'demo-wedding';
const base = `artifacts/savetheday-production/users/${ownerUid}`;
type Fns = Record<
  'previewGuestEmails' | 'sendGuestEmails' | 'createGuestShareLink' | 'verifyShareToken' | 'sendInvitationsV2',
  { run: (req: unknown) => Promise<any> }
>;

describe.skipIf(!RUN)('one-click sending on the Firestore emulator', () => {
  let db: Firestore;
  let fns: Fns;
  const call = (name: keyof Fns, data: Record<string, unknown> = {}, uid = ownerUid) =>
    fns[name].run({ auth: { uid }, data: { ownerUid, eventId, ...data } });
  const guestRef = (id: string) => db.doc(`${base}/events/${eventId}/guests/${id}`);
  const sentTo = () => send.mock.calls.map(([m]) => (m as Mail).to);
  const linkIn = (html: string) => html.match(/https:\/\/demo\.test\/\?[^"]+/)![0];
  const guestOf = (url: string) => new URL(url).searchParams.get('g');
  const rsvp = (deadlineAt: unknown) =>
    db.doc(`${base}/events/${eventId}/guestExperience/public`).set({ rsvp: { enabled: true, deadlineAt } });

  beforeAll(async () => {
    const host = process.env.FIRESTORE_EMULATOR_HOST || '';
    if (!host.includes('127.0.0.1') && !host.includes('localhost')) throw new Error(`Refusing to run against ${host}`);
    Object.assign(process.env, {
      GCLOUD_PROJECT: PROJECT, SMTP_URL: 'smtps://apikey:SG.fake@example.test:465',
      SMTP_FROM: 'hello@example.test', APP_BASE_URL: 'https://demo.test', LINK_SECRET: 'test-only',
    });
    if (getApps().length === 0) initializeApp({ projectId: PROJECT });
    db = getFirestore();
    fns = { ...(await import('../src/invitations')), ...(await import('../src/guestMailing')) } as unknown as Fns;
  });
  beforeEach(async () => {
    send.mockReset().mockResolvedValue({ ok: true, sent: true });
    qr.mockClear();
    await db.recursiveDelete(db.doc(base));
    await db.doc(`${base}/events/${eventId}`).set({ name: '示範婚禮', date: '2099-12-31', coOwners: ['partner'] });
    const rows: [string, Record<string, unknown>][] = [
      ['a', { email: 'a@example.com' }], ['b', { email: 'b@example.com' }], ['c', {}],
      ['p', { email: 'p@example.com', isHouseholdParent: true, householdId: 'code-p' }],
      ['k', { householdId: 'code-p' }],
    ];
    for (const [id, extra] of rows) {
      await guestRef(id).set({ guestId: `code-${id}`, eventId, name: `示範${id}`, headCount: 1, ...extra });
    }
  });
  afterAll(async () => {
    // Test files share one process; leave no closed connection behind.
    await Promise.all(getApps().map(deleteApp));
  });

  const sendAll = async (kind = 'invitation') => {
    const { recipients } = await call('previewGuestEmails', { kind });
    const guestDocIds = recipients.map((r: { guestDocId: string }) => r.guestDocId);
    if (guestDocIds.length > 0) await call('sendGuestEmails', { kind, guestDocIds });
    return guestDocIds.length as number;
  };

  it('emails everyone unsent once; a second round sends nothing', async () => {
    expect(await sendAll()).toBe(3);
    expect(sentTo().sort()).toEqual(['a@example.com', 'b@example.com', 'p@example.com']);
    expect((await guestRef('a').get()).data()).toMatchObject({ inviteStatus: 'sent' });
    expect(await sendAll()).toBe(0);
    await call('sendGuestEmails', { kind: 'invitation', guestDocIds: ['a', 'b', 'p'] });
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('sends once when two people press at the same moment', async () => {
    const ids = { kind: 'invitation', guestDocIds: ['a', 'b', 'p'] };
    await Promise.all([call('sendGuestEmails', ids), call('sendGuestEmails', ids, 'partner')]);
    expect(sentTo().sort()).toEqual(['a@example.com', 'b@example.com', 'p@example.com']);
  });

  it('gives each guest and family member their own link', async () => {
    await sendAll();
    for (const [mail] of send.mock.calls as [Mail][]) {
      expect(guestOf(linkIn(mail.html))).toBe(`code-${mail.to[0]}`);
    }
    const codes = (qr.mock.calls as unknown as [string][]).map(([url]) => guestOf(url)).sort();
    expect(codes).toEqual(['code-a', 'code-b', 'code-k', 'code-p']);
  });

  it('retries a refusal, but never an email that may have gone out', async () => {
    send.mockResolvedValueOnce({ ok: false, sent: false, error: 'bad address', statusCode: 400 })
      .mockResolvedValueOnce({ ok: false, sent: false, error: 'timeout', uncertain: true });
    await call('sendGuestEmails', { kind: 'invitation', guestDocIds: ['a', 'b'] });
    expect((await guestRef('a').get()).data()!.inviteStatus).toBe('failed');
    expect((await guestRef('b').get()).data()!.inviteStatus).toBe('unknown');
    const { recipients } = await call('previewGuestEmails', { kind: 'invitation' });
    expect(recipients.map((r: { guestDocId: string }) => r.guestDocId).sort()).toEqual(['a', 'p']);
  });

  it('stops at a mail service failure and leaves the rest unsent', async () => {
    send.mockResolvedValue({ ok: false, sent: false, error: 'Unauthorized', statusCode: 401 });
    const result = await call('sendGuestEmails', { kind: 'invitation', guestDocIds: ['a', 'b', 'p'] });
    expect(result).toEqual({ results: [{ guestDocId: 'a', status: 'failed' }], serviceError: '401' });
    expect(send).toHaveBeenCalledTimes(1);
    expect((await guestRef('b').get()).data()!.inviteStatus).toBeUndefined();
    const { recipients } = await call('previewGuestEmails', { kind: 'invitation' });
    expect(recipients).toHaveLength(3);
  });

  it('skips guests the invitation editor already wrote to', async () => {
    await call('sendInvitationsV2', { invitationId: 'default', guestIds: ['code-a'] });
    const { recipients } = await call('previewGuestEmails', { kind: 'invitation' });
    expect(recipients.map((r: { guestDocId: string }) => r.guestDocId)).not.toContain('a');
  });

  it('reminds only guests who have not replied, and only while RSVP is open', async () => {
    await sendAll();
    send.mockClear();
    await expect(call('previewGuestEmails', { kind: 'reminder' })).rejects.toMatchObject({ code: 'failed-precondition' });
    await rsvp(Date.now() - 1000);
    await expect(call('sendGuestEmails', { kind: 'reminder', guestDocIds: ['a'] }))
      .rejects.toMatchObject({ code: 'failed-precondition' });
    await rsvp(Timestamp.fromMillis(Date.parse('2099-11-30T15:59:59Z')));
    await guestRef('a').update({ rsvpStatus: 'attending' });
    await call('sendGuestEmails', { kind: 'reminder', guestDocIds: ['a'] });
    expect(send).not.toHaveBeenCalled();
    expect(await sendAll('reminder')).toBe(2);
    expect(sentTo().sort()).toEqual(['b@example.com', 'p@example.com']);
    expect((send.mock.calls[0][0] as Mail).html).toContain('2099年11月30日');
    expect(await sendAll('reminder')).toBe(0);
  });

  it('makes a working link for one guest, records the opening, and extends access', async () => {
    const { url } = await call('createGuestShareLink', { guestDocId: 'b' });
    expect(guestOf(url)).toBe('code-b');
    const token = new URL(url).searchParams.get('token');
    const link = db.doc(`${base}/guestLinks/phone`);
    await link.set({
      ownerUid, eventId, guestId: 'code-b', guestDocId: 'b', redeemedByUid: 'phone',
      expiresAt: Timestamp.fromMillis(Date.now() - 1000), revoked: false,
    });
    await fns.verifyShareToken.run({ auth: { uid: 'phone' }, data: { token } });
    expect((await guestRef('b').get()).data()!.linkOpenedAt).toBeTruthy();
    expect((await link.get()).data()!.expiresAt.toMillis()).toBeGreaterThan(Date.now());
    expect(((await guestRef('a').get()).data()!).linkOpenedAt).toBeUndefined();
    // The partner trying out a link is not the guest opening it.
    const own = await call('createGuestShareLink', { guestDocId: 'a' });
    await fns.verifyShareToken.run({ auth: { uid: 'partner' }, data: { token: new URL(own.url).searchParams.get('token') } });
    expect((await guestRef('a').get()).data()!.linkOpenedAt).toBeUndefined();
    const { recipients } = await call('previewGuestEmails', { kind: 'invitation' });
    expect(recipients.map((r: { guestDocId: string }) => r.guestDocId).sort()).toEqual(['a', 'p']);
  });

  it('repairs an old link row on this device instead of failing later', async () => {
    const { url } = await call('createGuestShareLink', { guestDocId: 'b' });
    const token = new URL(url).searchParams.get('token');
    const link = db.doc(`${base}/guestLinks/laptop`);
    await link.set({
      eventId, guestId: 'code-b', guestDocId: 'old-doc',
      expiresAt: Timestamp.fromMillis(Date.now() + 60_000), revoked: false,
    });
    await fns.verifyShareToken.run({ auth: { uid: 'laptop' }, data: { token } });
    expect((await link.get()).data()).toMatchObject({ ownerUid, guestDocId: 'b', redeemedByUid: 'laptop' });
  });

  it('refuses anyone but the couple', async () => {
    for (const name of ['previewGuestEmails', 'sendGuestEmails', 'createGuestShareLink'] as const) {
      await expect(call(name, { kind: 'invitation', guestDocIds: ['a'], guestDocId: 'a' }, 'stranger'))
        .rejects.toMatchObject({ code: 'permission-denied' });
    }
    await expect(call('sendInvitationsV2', { invitationId: 'default', guestIds: ['code-a'] }, 'stranger'))
      .rejects.toMatchObject({ code: 'permission-denied' });
    expect(send).not.toHaveBeenCalled();
  });
});
