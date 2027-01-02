/**
 * 分享流程連結 callables. The couple makes a link per person (photographer,
 * make-up artist, MC). Whoever opens it sees the rundown without signing in
 * and can suggest changes; nothing changes until the couple approves.
 *
 * Links and suggestions: .../events/{eventId}/rundownShare/main
 * Token lookup:          artifacts/{appId}/rundownShareLinks/{token}
 * No client rule matches either, so direct reads and writes are denied.
 */

import { randomBytes } from 'node:crypto';
import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { OwnershipError, assertOwnerOrCoOwner } from './guestExperience.pure';
import { coupleRecipients } from './taskActivityAlert.pure';
import {
  LINK_TOKEN_PATTERN,
  MAX_LINKS,
  MAX_PENDING_PER_LINK,
  alertText,
  buildSuggestion,
  hasMoved,
  sharedSlots,
  slotFields,
  storedLinks,
  storedSuggestions,
  text,
  trimSuggestions,
  type ShareLink,
  type Suggestion,
} from './rundownShare.pure';

const db = getFirestore();
const APP_ID = 'savetheday-production';
const OPTIONS = { cors: true, region: 'us-central1' };

const eventRef = (ownerUid: string, eventId: string) =>
  db.doc(`artifacts/${APP_ID}/users/${ownerUid}/events/${eventId}`);
const shareRef = (ownerUid: string, eventId: string) => eventRef(ownerUid, eventId).collection('rundownShare').doc('main');
const linkRef = (token: string) => db.doc(`artifacts/${APP_ID}/rundownShareLinks/${token}`);

const idArg = (value: unknown) => {
  const s = String(value ?? '').trim().slice(0, 128);
  return s && !s.includes('/') ? s : '';
};
const newId = () => randomBytes(9).toString('base64url');
const notFound = () => new HttpsError('not-found', 'link not found');

async function couple(req: CallableRequest) {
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
  return { ownerUid, eventId };
}

/** The event behind a token. The caller must still check the link is listed on the share doc. */
async function byToken(token: unknown) {
  if (typeof token !== 'string' || !LINK_TOKEN_PATTERN.test(token)) throw notFound();
  const snap = await linkRef(token).get();
  const ownerUid = idArg(snap.get('ownerUid'));
  const eventId = idArg(snap.get('eventId'));
  if (!snap.exists || !ownerUid || !eventId) throw notFound();
  return { ownerUid, eventId, token };
}

const findLink = (links: ShareLink[], token: string) => {
  const link = links.find((l) => l.token === token);
  if (!link) throw notFound();
  return link;
};

/** What the sender may see of their own suggestions. */
const ownSuggestions = (list: Suggestion[], linkId: string) =>
  list
    .filter((s) => s.linkId === linkId)
    .map(({ id, from, entryId, entryTitle, before, change, note, status, at }) => ({ id, from, entryId, entryTitle, before, change, note, status, at }));

/** Link holder: the rundown plus the suggestions sent from this link. */
export const rundownShareView = onCall(OPTIONS, async (req) => {
  const { ownerUid, eventId, token } = await byToken(req.data?.token);
  const [share, event, rundown] = await Promise.all([
    shareRef(ownerUid, eventId).get(),
    eventRef(ownerUid, eventId).get(),
    eventRef(ownerUid, eventId).collection('rundown').select('title', 'startTime', 'durationMin', 'location', 'cue', 'notes').get(),
  ]);
  const link = findLink(storedLinks(share.get('links')), token);
  if (!event.exists) throw notFound();
  return {
    ok: true,
    title: text(event.get('name'), 80),
    date: text(event.get('date'), 20),
    name: link.name,
    slots: sharedSlots(rundown.docs.map((d) => ({ id: d.id, ...d.data() })), link.showNotes),
    suggestions: ownSuggestions(storedSuggestions(share.get('suggestions')), link.id),
  };
});

/** Link holder: suggest a change, a new item or leave a note. */
export const rundownShareSuggest = onCall(OPTIONS, async (req) => {
  const { ownerUid, eventId, token } = await byToken(req.data?.token);
  const ref = shareRef(ownerUid, eventId);
  const entryId = idArg(req.data?.entryId);
  const result = await db.runTransaction(async (tx) => {
    const share = await tx.get(ref);
    const link = findLink(storedLinks(share.get('links')), token);
    const list = storedSuggestions(share.get('suggestions'));
    if (list.filter((s) => s.linkId === link.id && s.status === 'pending').length >= MAX_PENDING_PER_LINK) {
      throw new HttpsError('resource-exhausted', 'too many waiting suggestions');
    }
    const entry = entryId ? await tx.get(eventRef(ownerUid, eventId).collection('rundown').doc(entryId)) : null;
    const built = buildSuggestion({ ...req.data, entryId }, entry?.exists ? slotFields(entry.data() ?? {}) : null);
    if ('error' in built) throw new HttpsError('invalid-argument', built.error);
    const suggestion: Suggestion = { id: newId(), linkId: link.id, linkName: link.name, ...built.draft, status: 'pending', at: Date.now() };
    const next = trimSuggestions([...list, suggestion]);
    tx.update(ref, { suggestions: next, updatedAt: FieldValue.serverTimestamp() });
    return { suggestion, mine: ownSuggestions(next, link.id) };
  });

  // The suggestion is saved; a failed bell alert must not make the sender send it twice.
  try {
    const event = await eventRef(ownerUid, eventId).get();
    const { suggestion: s } = result;
    await Promise.all(coupleRecipients(ownerUid, event.get('coOwners'), null).map((uid) =>
      db.doc(`artifacts/${APP_ID}/users/${uid}/notifications/rundown-suggestion_${s.id}_${uid}`).set({
        type: 'rundown-suggestion',
        notificationVersion: 1,
        recipientUid: uid,
        ownerUid,
        eventId,
        kind: 'rundown',
        parentId: s.entryId,
        parentTitle: s.entryTitle,
        authorName: s.from,
        authorRole: 'vendor',
        text: alertText(s),
        createdAt: FieldValue.serverTimestamp(),
        source: 'callable:rundownShareSuggest',
      })));
  } catch (err) {
    console.error('[rundownShare] bell alert failed', (err as Error)?.message);
  }
  return { ok: true, suggestions: result.mine };
});

/** Couple: links and suggestions. */
export const rundownShareGet = onCall(OPTIONS, async (req) => {
  const { ownerUid, eventId } = await couple(req);
  const share = await shareRef(ownerUid, eventId).get();
  return { ok: true, links: storedLinks(share.get('links')), suggestions: storedSuggestions(share.get('suggestions')) };
});

/** Couple: make or cancel a link. */
export const rundownShareLink = onCall(OPTIONS, async (req) => {
  const { ownerUid, eventId } = await couple(req);
  const ref = shareRef(ownerUid, eventId);
  const action = req.data?.action;
  if (action !== 'create' && action !== 'revoke') throw new HttpsError('invalid-argument', 'action must be create or revoke');
  const links = await db.runTransaction(async (tx) => {
    const share = await tx.get(ref);
    const current = storedLinks(share.get('links'));
    if (action === 'revoke') {
      const gone = current.find((l) => l.id === req.data?.linkId);
      if (!gone) return current;
      const next = current.filter((l) => l !== gone);
      tx.delete(linkRef(gone.token));
      tx.set(ref, { links: next }, { merge: true });
      return next;
    }
    const name = text(req.data?.name, 30);
    if (!name) throw new HttpsError('invalid-argument', 'name');
    if (current.length >= MAX_LINKS) throw new HttpsError('resource-exhausted', 'too many links');
    const link: ShareLink = { id: newId(), name, token: randomBytes(24).toString('base64url'), showNotes: req.data?.showNotes === true, createdAt: Date.now() };
    const next = [...current, link];
    tx.set(linkRef(link.token), { ownerUid, eventId, createdAt: FieldValue.serverTimestamp() });
    tx.set(ref, { links: next }, { merge: true });
    return next;
  });
  return { ok: true, links };
});

/**
 * Couple: approve or decline. If the item was edited after the suggestion
 * was sent, answers { conflict: true } and changes nothing until it is
 * called again with force.
 */
export const rundownShareDecide = onCall(OPTIONS, async (req) => {
  const { ownerUid, eventId } = await couple(req);
  const ref = shareRef(ownerUid, eventId);
  const approve = req.data?.approve === true;
  return db.runTransaction(async (tx) => {
    const [share, event] = await Promise.all([tx.get(ref), tx.get(eventRef(ownerUid, eventId))]);
    const list = storedSuggestions(share.get('suggestions'));
    const target = list.find((s) => s.id === req.data?.id);
    if (!target) throw new HttpsError('not-found', 'suggestion not found');
    // A second tap, or the partner got there first.
    if (target.status !== 'pending') return { ok: true, suggestions: list };

    if (approve && Object.keys(target.change).length > 0) {
      const rundown = eventRef(ownerUid, eventId).collection('rundown');
      const stamp = { eventId, eventName: event.get('name') ?? null, eventDate: event.get('date') ?? null, updatedAt: Date.now() };
      if (target.entryId) {
        const entry = await tx.get(rundown.doc(target.entryId));
        if (!entry.exists) throw new HttpsError('failed-precondition', 'gone');
        if (req.data?.force !== true && hasMoved(target, slotFields(entry.data() ?? {}))) return { ok: false, conflict: true, suggestions: list };
        tx.update(entry.ref, { ...target.change, ...stamp });
      } else {
        // The id comes from the suggestion, so approving twice cannot add it twice.
        tx.set(rundown.doc(`suggested-${target.id}`), {
          notes: '', cue: '', group: 'prep', assignedHelpers: [], assignedVendorUid: null, assignedVendorName: null,
          ...target.change, ...stamp, createdAt: Date.now(),
        });
      }
    }
    const next = trimSuggestions(list.map((s) => (s.id === target.id ? { ...s, status: approve ? 'approved' as const : 'declined' as const } : s)));
    tx.update(ref, { suggestions: next, updatedAt: FieldValue.serverTimestamp() });
    return { ok: true, suggestions: next };
  });
});
