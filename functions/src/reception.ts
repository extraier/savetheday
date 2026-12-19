/**
 * Wedding-day reception callables.
 *
 * Check-in itself stays a client transaction (scanLog/{guestDocId}
 * is create-only). These three need the Admin SDK:
 *   undoCheckIn — delete the scan log and append an audit row
 *   addWalkInGuest — create a guest, which clients with canScan cannot do
 *   findSeat — search live seating without listing every name
 */

import { createHash, randomBytes } from 'node:crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { receptionDirectoryProjection } from './guestGifts.pure';
import {
  cashGiftTotals,
  matchGuestsByPhone,
  validateCashGiftCents,
  canUndoCheckIn,
  findSeatQueryError,
  matchLiveGuests,
  findSeatAdmission,
  validateWalkIn,
} from './reception.pure';

const db = getFirestore();
const APP_ID = 'savetheday-production';
const REGION = 'us-central1';

const eventRef = (ownerUid: string, eventId: string) =>
  db.doc(`artifacts/${APP_ID}/users/${ownerUid}/events/${eventId}`);

const guestRef = (ownerUid: string, eventId: string, guestDocId: string) =>
  eventRef(ownerUid, eventId).collection('guests').doc(guestDocId);

async function callerRole(uid: string, ownerUid: string, eventId: string): Promise<'owner' | 'helper' | null> {
  if (uid === ownerUid) return 'owner';
  const eventSnap = await eventRef(ownerUid, eventId).get();
  if (!eventSnap.exists) return null;
  const coOwners = eventSnap.data()?.coOwners;
  if (Array.isArray(coOwners) && coOwners.includes(uid)) return 'owner';
  const coSnap = await db.doc(`artifacts/${APP_ID}/users/${ownerUid}/coOwners/${uid}`).get();
  if (coSnap.exists && coSnap.data()?.status === 'active') return 'owner';
  const helperSnap = await db.doc(`artifacts/${APP_ID}/users/${ownerUid}/helpers/${uid}`).get();
  if (!helperSnap.exists) return null;
  const helper = helperSnap.data() || {};
  if (helper.status !== 'active' || helper.eventId !== eventId) return null;
  if (helper.perms?.canScan !== true) return null;
  return 'helper';
}

function requireIds(data: { ownerUid?: unknown; eventId?: unknown; guestId?: unknown }) {
  const ownerUid = String(data.ownerUid || '').trim();
  const eventId = String(data.eventId || '').trim();
  const guestId = String(data.guestId || '').trim();
  if (!ownerUid || !eventId || !guestId) {
    throw new HttpsError('invalid-argument', 'ownerUid, eventId and guestId required.');
  }
  return { ownerUid, eventId, guestId };
}

export const undoCheckIn = onCall({ cors: true, region: REGION }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const { ownerUid, eventId, guestId } = requireIds(req.data || {});
  const reason = String(req.data?.reason || '').trim().slice(0, 200);
  const role = await callerRole(req.auth.uid, ownerUid, eventId);
  if (!role) throw new HttpsError('permission-denied', 'Not allowed to undo this check-in.');

  const guest = guestRef(ownerUid, eventId, guestId);
  const log = eventRef(ownerUid, eventId).collection('scanLog').doc(guestId);
  const checkIn = eventRef(ownerUid, eventId).collection('seatingCheckIns').doc(guestId);
  const audit = eventRef(ownerUid, eventId).collection('checkInAudit').doc();

  await db.runTransaction(async (tx) => {
    const [guestSnap, logSnap, eventSnap] = await Promise.all([
      tx.get(guest), tx.get(log), tx.get(eventRef(ownerUid, eventId)),
    ]);
    if (!guestSnap.exists || guestSnap.data()?.hasAttended !== true) {
      throw new HttpsError('failed-precondition', '這位賓客未報到。');
    }
    const scannedBy = String(logSnap.data()?.helperUid || guestSnap.data()?.lastScannedBy || '');
    const scannedAt = typeof logSnap.data()?.scannedAt === 'number'
      ? logSnap.data()?.scannedAt
      : (typeof guestSnap.data()?.lastScannedAt === 'number' ? guestSnap.data()?.lastScannedAt : null);
    const decision = canUndoCheckIn({
      isOwner: role === 'owner',
      actorUid: req.auth!.uid,
      scannedBy,
      scannedAt,
      now: Date.now(),
    });
    if (!decision.ok) {
      throw new HttpsError(
        'permission-denied',
        decision.reason === 'too-late' ? '只可以撤銷自己 10 分鐘內的簽到。' : '只可以撤銷自己的簽到。',
      );
    }
    tx.update(guest, {
      hasAttended: false,
      lastScannedBy: FieldValue.delete(),
      lastScannedByName: FieldValue.delete(),
      lastScannedAt: FieldValue.delete(),
    });
    tx.delete(log);
    tx.delete(checkIn);
    tx.set(audit, {
      guestDocId: guestId,
      guestName: guestSnap.data()?.name || '',
      action: 'undo',
      undoneBy: req.auth!.uid,
      undoneAt: Date.now(),
      previousHelperUid: scannedBy,
      previousScannedAt: scannedAt,
      reason,
    });
    const current = eventSnap.data()?.attendedCount;
    if (typeof current === 'number' && Number.isFinite(current)) {
      tx.update(eventRef(ownerUid, eventId), { attendedCount: Math.max(0, current - 1) });
    }
  });
  return { ok: true };
});

export const addWalkInGuest = onCall({ cors: true, region: REGION }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const ownerUid = String(req.data?.ownerUid || '').trim();
  const eventId = String(req.data?.eventId || '').trim();
  if (!ownerUid || !eventId) throw new HttpsError('invalid-argument', 'ownerUid and eventId required.');
  const role = await callerRole(req.auth.uid, ownerUid, eventId);
  if (!role) throw new HttpsError('permission-denied', 'Not allowed to add a walk-in.');
  const parsed = validateWalkIn(req.data || {});
  if (!parsed.ok) throw new HttpsError('invalid-argument', parsed.error);

  const guest = eventRef(ownerUid, eventId).collection('guests').doc();
  const guestCode = randomBytes(4).toString('hex').toUpperCase();
  const now = Date.now();
  const helperName = String(req.data?.helperName || '').trim() || req.auth.token.name || '接待';
  const data = {
    eventId,
    guestId: guestCode,
    name: parsed.name,
    headCount: parsed.partySize,
    tableNumber: parsed.tableNumber,
    note: parsed.note,
    source: 'walk-in',
    addedBy: req.auth.uid,
    addedAt: now,
    hasAttended: true,
    lastScannedBy: req.auth.uid,
    lastScannedByName: helperName,
    lastScannedAt: now,
  };
  const batch = db.batch();
  batch.set(guest, data);
  const includeAllergies = (await eventRef(ownerUid, eventId).get()).get('receptionCanSeeAllergies') === true;
  batch.set(eventRef(ownerUid, eventId).collection('guestDirectory').doc(guest.id), receptionDirectoryProjection(data, { includeAllergies }));
  batch.set(eventRef(ownerUid, eventId).collection('scanLog').doc(guest.id), {
    guestId: guestCode,
    guestDocId: guest.id,
    guestName: parsed.name,
    helperUid: req.auth.uid,
    helperName,
    eventId,
    scannedAt: now,
    tableLabel: parsed.tableNumber === '未分配' ? null : parsed.tableNumber,
  });
  batch.set(eventRef(ownerUid, eventId).collection('seatingCheckIns').doc(guest.id), {
    guestId: guest.id,
    tableId: null,
    scannedAt: now,
    helperUid: req.auth.uid,
  });
  await batch.commit();
  return {
    ok: true,
    guestDocId: guest.id,
    guestId: guestCode,
    name: parsed.name,
    tableNumber: parsed.tableNumber,
    partySize: parsed.partySize,
  };
});

function clientIp(req: { rawRequest?: { ip?: string; headers?: Record<string, unknown> } }): string {
  const forwarded = req.rawRequest?.headers?.['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : String(forwarded || req.rawRequest?.ip || 'unknown');
  return raw.split(',')[0].trim() || 'unknown';
}

export const findSeat = onCall({ cors: true, region: REGION }, async (req) => {
  const token = String(req.data?.token || '').trim();
  const query = String(req.data?.query || '').trim();
  if (!token || token.length < 16) throw new HttpsError('not-found', '搵唔到呢個座位表');
  const queryError = findSeatQueryError(query);
  if (queryError) throw new HttpsError('invalid-argument', '請再輸入多幾個字');

  const publisher = await db.doc(`artifacts/${APP_ID}/seatingPublishers/${token}`).get();
  const chart = await db.doc(`artifacts/${APP_ID}/publicSeating/${token}`).get();
  const expiresAt = chart.data()?.expiresAt;
  if (!publisher.exists || !chart.exists || typeof expiresAt !== 'number' || expiresAt <= Date.now()) {
    throw new HttpsError('not-found', '搵唔到呢個座位表');
  }
  const ownerUid = String(publisher.data()?.ownerUid || '');
  const eventId = String(publisher.data()?.eventId || chart.data()?.eventId || '');
  if (!ownerUid || !eventId) throw new HttpsError('not-found', '搵唔到呢個座位表');

  const ipHash = createHash('sha256').update(clientIp(req)).digest('hex').slice(0, 16);
  const bucket = Math.floor(Date.now() / 60_000);
  const rateId = (suffix: string) => `${token}_${suffix}`.replace(/\//g, '_');
  const tokenRef = db.doc(`artifacts/${APP_ID}/findSeatRate/${rateId('token')}`);
  const ipRef = db.doc(`artifacts/${APP_ID}/findSeatRate/${rateId(ipHash)}`);
  await db.runTransaction(async (tx) => {
    const tokenSnap = await tx.get(tokenRef);
    const ipSnap = await tx.get(ipRef);
    const tokenCount = (tokenSnap.data()?.bucket === bucket ? Number(tokenSnap.data()?.count || 0) : 0) + 1;
    const ipCount = (ipSnap.data()?.bucket === bucket ? Number(ipSnap.data()?.count || 0) : 0) + 1;
    if (findSeatAdmission({ tokenCount, ipCount }) === 'block') {
      throw new HttpsError('resource-exhausted', '搜尋太密，請稍後再試。');
    }
    tx.set(tokenRef, { bucket, count: tokenCount, token });
    tx.set(ipRef, { bucket, count: ipCount, token });
  });

  // Known cost: each search reads guests, tableAssignments, and tables
  // (400+ reads on a full banquet). Fine at current sizes. A later
  // option is one compact live index doc per event.
  const root = eventRef(ownerUid, eventId);
  const [guestSnap, assignmentSnap, tableSnap] = await Promise.all([
    root.collection('guests').get(),
    root.collection('tableAssignments').get(),
    root.collection('tables').get(),
  ]);
  const result = matchLiveGuests(
    guestSnap.docs.map((row) => ({ id: row.id, ...row.data() })),
    assignmentSnap.docs.map((row) => row.data()),
    tableSnap.docs.map((row) => ({ id: row.id, ...row.data() })),
    query,
  );
  return { ok: true, matches: result.matches, updatedAt: result.updatedAt };
});

/** Couple setting: reception may see guest allergies. Default off. Rewrites this event's directory. */
export const setReceptionAllergyVisibility = onCall({ cors: true, region: REGION }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const ownerUid = String(req.data?.ownerUid || '').trim();
  const eventId = String(req.data?.eventId || '').trim();
  if (!ownerUid || !eventId) throw new HttpsError('invalid-argument', 'ownerUid and eventId required.');
  if (typeof req.data?.enabled !== 'boolean') throw new HttpsError('invalid-argument', 'enabled must be boolean.');
  const role = await callerRole(req.auth.uid, ownerUid, eventId);
  if (role !== 'owner') throw new HttpsError('permission-denied', 'Only the couple can change this.');
  const enabled = req.data.enabled === true;
  const root = eventRef(ownerUid, eventId);
  await root.set({ receptionCanSeeAllergies: enabled, receptionAllergySettingAt: Date.now() }, { merge: true });
  const guests = await root.collection('guests').get();
  let batch = db.batch();
  let ops = 0;
  let rewritten = 0;
  for (const guest of guests.docs) {
    batch.set(
      root.collection('guestDirectory').doc(guest.id),
      receptionDirectoryProjection(guest.data() || {}, { includeAllergies: enabled }),
    );
    ops += 1;
    rewritten += 1;
    if (ops >= 400) {
      await batch.commit();
      batch = db.batch();
      ops = 0;
    }
  }
  if (ops) await batch.commit();
  return { ok: true, enabled, rewritten };
});

// ---------------------------------------------------------------------------
// Check-in desk: phone search and cash 人情 in the same step.

/** Owner, co-owner, or a scan helper with 睇人情金額 permission. */
async function mayRecordGift(uid: string, ownerUid: string, eventId: string): Promise<boolean> {
  const role = await callerRole(uid, ownerUid, eventId);
  if (role === 'owner') return true;
  if (role !== 'helper') return false;
  const helperSnap = await db.doc(`artifacts/${APP_ID}/users/${ownerUid}/helpers/${uid}`).get();
  return helperSnap.data()?.perms?.canViewGiftAmount === true;
}

export const findGuestsByPhone = onCall({ cors: true, region: REGION }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const ownerUid = String(req.data?.ownerUid || '').trim();
  const eventId = String(req.data?.eventId || '').trim();
  if (!ownerUid || !eventId) throw new HttpsError('invalid-argument', 'ownerUid and eventId required.');
  const role = await callerRole(req.auth.uid, ownerUid, eventId);
  if (!role) throw new HttpsError('permission-denied', 'Not allowed to search this guest list.');
  const snap = await eventRef(ownerUid, eventId).collection('guests').select('phone').get();
  const ids = matchGuestsByPhone(
    snap.docs.map((d) => ({ id: d.id, phone: d.get('phone') })),
    String(req.data?.query ?? '').slice(0, 40),
  );
  return { ids };
});

export const recordCashGift = onCall({ cors: true, region: REGION }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const { ownerUid, eventId, guestId } = requireIds(req.data || {});
  const cents = validateCashGiftCents(req.data?.amountCents);
  if (cents === null) throw new HttpsError('invalid-argument', 'Amount must be whole dollars, HK$1 to HK$100,000.');
  if (!(await mayRecordGift(req.auth.uid, ownerUid, eventId))) {
    throw new HttpsError('permission-denied', 'Not allowed to record gifts for this wedding.');
  }

  const guest = guestRef(ownerUid, eventId, guestId);
  const gift = eventRef(ownerUid, eventId).collection('guestGifts').doc(guestId);
  const audit = eventRef(ownerUid, eventId).collection('payments').doc();

  const totals = await db.runTransaction(async (tx) => {
    const [guestSnap, giftSnap] = await Promise.all([tx.get(guest), tx.get(gift)]);
    if (!guestSnap.exists) throw new HttpsError('not-found', 'Guest not found.');
    const before = giftSnap.data() || {};
    const next = cashGiftTotals(before, cents);
    tx.set(gift, {
      ...next,
      guestId: guestSnap.data()?.guestId || null,
      lastGiftedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    tx.set(audit, {
      method: 'cash',
      guestDocId: guestId,
      amountCents: cents,
      previousCashCents: typeof before.cashGiftCents === 'number' ? before.cashGiftCents : null,
      recordedByUid: req.auth!.uid,
      createdAt: FieldValue.serverTimestamp(),
    });
    return next;
  });
  return { ok: true, giftAmount: totals.giftAmount, cashGiftCents: totals.cashGiftCents };
});
