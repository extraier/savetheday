/**
 * Photographer shot list callables. One doc per event at
 * .../events/{eventId}/shotList/main, reached only through these
 * callables (no client rule matches it, so direct reads are denied).
 *
 * The couple (owner or co-owner) edits the list and can tick. A share
 * link (artifacts/{appId}/shotListLinks/{token}) lets a photographer or
 * helper see the list and tick items without logging in, but not edit.
 */

import { randomBytes } from 'node:crypto';
import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { OwnershipError, assertOwnerOrCoOwner } from './guestExperience.pure';
import { SHOT_TOKEN_PATTERN, cleanShots, linkedSlots, storedShots, tickShot } from './shotList.pure';

const db = getFirestore();
const APP_ID = 'savetheday-production';
const REGION = 'us-central1';

const eventRef = (ownerUid: string, eventId: string) =>
  db.doc(`artifacts/${APP_ID}/users/${ownerUid}/events/${eventId}`);
const listRef = (ownerUid: string, eventId: string) => eventRef(ownerUid, eventId).collection('shotList').doc('main');
const linkRef = (token: string) => db.doc(`artifacts/${APP_ID}/shotListLinks/${token}`);

type Access = { ownerUid: string; eventId: string; couple: boolean };

const idArg = (value: unknown) => {
  const s = String(value ?? '').trim().slice(0, 128);
  return s && !s.includes('/') ? s : '';
};

/** The couple by sign-in, or anyone holding the current share link. */
async function access(req: CallableRequest, coupleOnly = false): Promise<Access> {
  const token = req.data?.token;
  if (token !== undefined && !coupleOnly) {
    if (typeof token !== 'string' || !SHOT_TOKEN_PATTERN.test(token)) throw new HttpsError('not-found', 'link not found');
    const link = await linkRef(token).get();
    const ownerUid = idArg(link.get('ownerUid'));
    const eventId = idArg(link.get('eventId'));
    if (!link.exists || !ownerUid || !eventId) throw new HttpsError('not-found', 'link not found');
    const list = await listRef(ownerUid, eventId).get();
    // A link replaced by a newer one, or cancelled, is dead.
    if (list.get('linkToken') !== token) throw new HttpsError('not-found', 'link not found');
    return { ownerUid, eventId, couple: false };
  }
  if (!req.auth?.uid) throw new HttpsError('unauthenticated', 'sign in required');
  const ownerUid = idArg(req.data?.ownerUid);
  const eventId = idArg(req.data?.eventId);
  if (!ownerUid || !eventId) throw new HttpsError('invalid-argument', 'ownerUid and eventId required');
  const snap = await eventRef(ownerUid, eventId).get();
  try {
    assertOwnerOrCoOwner(snap.data(), ownerUid, req.auth.uid);
  } catch (err) {
    if (err instanceof OwnershipError) throw new HttpsError(err.code, err.message);
    throw err;
  }
  return { ownerUid, eventId, couple: true };
}

export const shotListGet = onCall({ cors: true, region: REGION }, async (req) => {
  const a = await access(req);
  const [list, event, rundown] = await Promise.all([
    listRef(a.ownerUid, a.eventId).get(),
    eventRef(a.ownerUid, a.eventId).get(),
    eventRef(a.ownerUid, a.eventId).collection('rundown').select('title', 'startTime').get(),
  ]);
  const shots = storedShots(list.get('items'));
  const slots = linkedSlots(shots, rundown.docs.map((d) => ({ id: d.id, ...d.data() })));
  const title = typeof event.get('name') === 'string' ? String(event.get('name')).slice(0, 80) : '';
  const linkToken = a.couple && typeof list.get('linkToken') === 'string' ? list.get('linkToken') : null;
  return { ok: true, title, shots, slots, canEdit: a.couple, linkToken };
});

export const shotListSave = onCall({ cors: true, region: REGION }, async (req) => {
  const a = await access(req, true);
  const ref = listRef(a.ownerUid, a.eventId);
  const shots = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const next = cleanShots(req.data?.shots, storedShots(snap.get('items')));
    tx.set(ref, { items: next, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return next;
  });
  return { ok: true, shots };
});

export const shotListTick = onCall({ cors: true, region: REGION }, async (req) => {
  const a = await access(req);
  const id = String(req.data?.id ?? '');
  const done = req.data?.done === true;
  const ref = listRef(a.ownerUid, a.eventId);
  const shots = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const next = tickShot(storedShots(snap.get('items')), id, done, Date.now());
    if (!next) throw new HttpsError('not-found', 'shot not found');
    tx.update(ref, { items: next, updatedAt: FieldValue.serverTimestamp() });
    return next;
  });
  return { ok: true, shots };
});

export const shotListLink = onCall({ cors: true, region: REGION }, async (req) => {
  const a = await access(req, true);
  const action = req.data?.action;
  if (action !== 'create' && action !== 'revoke') throw new HttpsError('invalid-argument', 'action must be create or revoke');
  const ref = listRef(a.ownerUid, a.eventId);
  const previous = (await ref.get()).get('linkToken');
  const batch = db.batch();
  if (typeof previous === 'string' && SHOT_TOKEN_PATTERN.test(previous)) batch.delete(linkRef(previous));
  if (action === 'revoke') {
    batch.set(ref, { linkToken: FieldValue.delete() }, { merge: true });
    await batch.commit();
    return { ok: true, token: null };
  }
  const token = randomBytes(24).toString('base64url');
  batch.set(linkRef(token), { ownerUid: a.ownerUid, eventId: a.eventId, createdAt: FieldValue.serverTimestamp() });
  batch.set(ref, { linkToken: token }, { merge: true });
  await batch.commit();
  return { ok: true, token };
});
