/**
 * Venue slideshow link. The couple (owner or co-owner) creates a link
 * that opens a full-screen slideshow on the venue's computer with no
 * login, and can cancel it at any time. The link maps to
 * artifacts/{appId}/venueLinks/{token}; clients never read that
 * collection (no rule allows it), only these callables do.
 */

import { randomBytes } from 'node:crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { OwnershipError, assertOwnerOrCoOwner } from './guestExperience.pure';
import { VENUE_TOKEN_PATTERN, buildSlides, venueTheme } from './venueSlideshow.pure';

const db = getFirestore();
const APP_ID = 'savetheday-production';
const REGION = 'us-central1';

const eventRef = (ownerUid: string, eventId: string) =>
  db.doc(`artifacts/${APP_ID}/users/${ownerUid}/events/${eventId}`);
const linkRef = (token: string) => db.doc(`artifacts/${APP_ID}/venueLinks/${token}`);

export const setVenueLink = onCall({ cors: true, region: REGION }, async (req) => {
  if (!req.auth?.uid) throw new HttpsError('unauthenticated', 'sign in required');
  const ownerUid = String(req.data?.ownerUid ?? '').trim().slice(0, 128);
  const eventId = String(req.data?.eventId ?? '').trim().slice(0, 128);
  const action = req.data?.action;
  if (!ownerUid || !eventId || ownerUid.includes('/') || eventId.includes('/')) {
    throw new HttpsError('invalid-argument', 'ownerUid and eventId required');
  }
  if (action !== 'create' && action !== 'revoke' && action !== 'theme') {
    throw new HttpsError('invalid-argument', 'action must be create, revoke or theme');
  }
  const theme = venueTheme(req.data?.theme);

  const event = eventRef(ownerUid, eventId);
  const snap = await event.get();
  try {
    assertOwnerOrCoOwner(snap.data(), ownerUid, req.auth.uid);
  } catch (err) {
    if (err instanceof OwnershipError) throw new HttpsError(err.code, err.message);
    throw err;
  }

  const previous = snap.get('venueLinkToken');
  if (action === 'theme') {
    // Colour change keeps the same link; the venue screen picks it up on its next refresh.
    await event.update({ venueTheme: theme });
    return { ok: true, token: typeof previous === 'string' ? previous : null, theme };
  }
  const batch = db.batch();
  if (typeof previous === 'string' && VENUE_TOKEN_PATTERN.test(previous)) batch.delete(linkRef(previous));
  if (action === 'revoke') {
    batch.update(event, { venueLinkToken: FieldValue.delete() });
    await batch.commit();
    return { ok: true, token: null, theme };
  }
  const token = randomBytes(24).toString('base64url');
  batch.set(linkRef(token), { ownerUid, eventId, createdAt: FieldValue.serverTimestamp(), createdBy: req.auth.uid });
  batch.update(event, { venueLinkToken: token, venueTheme: theme });
  await batch.commit();
  return { ok: true, token, theme };
});

export const getVenueSlideshow = onCall({ cors: true, region: REGION }, async (req) => {
  const token = String(req.data?.token ?? '');
  if (!VENUE_TOKEN_PATTERN.test(token)) throw new HttpsError('not-found', 'link not found');
  const link = await linkRef(token).get();
  const ownerUid = String(link.get('ownerUid') ?? '');
  const eventId = String(link.get('eventId') ?? '');
  if (!link.exists || !ownerUid || !eventId) throw new HttpsError('not-found', 'link not found');

  const event = eventRef(ownerUid, eventId);
  const [eventSnap, photoSnap, guestSnap] = await Promise.all([
    event.get(),
    event.collection('photos').orderBy('createdAt', 'desc').limit(300).get(),
    event.collection('guests').select('name', 'guestMessage', 'guestMessageHidden', 'guestMessageUpdatedAt').get(),
  ]);
  // A link left behind after a newer one was made is dead too.
  if (!eventSnap.exists || eventSnap.get('venueLinkToken') !== token) throw new HttpsError('not-found', 'link not found');

  const title = typeof eventSnap.get('name') === 'string' ? String(eventSnap.get('name')).slice(0, 80) : '';
  const slides = buildSlides(
    photoSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    guestSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
  );
  return { ok: true, title, slides, theme: venueTheme(eventSnap.get('venueTheme')) };
});
