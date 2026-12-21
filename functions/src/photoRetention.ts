/**
 * Guest photo retention: 24 months after the wedding, guest photos
 * are deleted (one free 12-month extension; permanent-archive
 * weddings are exempt). Rules live in photoRetention.pure.ts.
 *
 *   dailyPhotoRetentionSweep — 03:45 HKT. Sends the 30-day and 7-day
 *     notices (email from the mail sender, replies go to support@)
 *     and deletes due photos through the same /api/photo-delete
 *     proxy the app uses.
 *   getPhotoRetention        — couple reads the status for the banner.
 *   extendPhotoRetention     — couple uses the one free extension.
 *
 * Safety: PHOTO_RETENTION_MODE (env, functions/.env.savetheday-2377a) defaults to 'report'. In report mode
 * nothing is emailed, written or deleted; the admin gets a Telegram
 * summary of what live mode would do. Set it to 'live' only after
 * the admin has checked the reports.
 *
 * State lives in events/{e}/privateUsage/photoRetention, which the
 * rules make server-only, so couples cannot reset their own notices
 * or extend twice.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldPath } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { sendViaSendgrid } from './sendgridMailer';
import { getHmacKey, signToken } from './hmac';
import { computeEntitlement, mapStoredUnlock } from './entitlementResolver';
import { ADMIN_TELEGRAM_SECRETS, sendAdminTelegram } from './adminAlerts';
import {
  FIRST_NOTICE_DAYS,
  RETENTION_MONTHS,
  addMonthsHkt,
  daysLeft,
  hktDateLabel,
  parseWeddingDateMs,
  planRetention,
  retentionEmail,
  type RetentionState,
} from './photoRetention.pure';

if (getApps().length === 0) initializeApp();
const db = getFirestore();

const APP_ID = 'savetheday-production';
const SUPPORT_EMAIL = 'support@savetheday.io';
const DAY_MS = 24 * 60 * 60 * 1000;
// Per run, to keep proxy calls (Vercel CPU) small; the rest go next day.
const MAX_PHOTO_DELETES_PER_RUN = 300;
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;

const SMTP_URL = defineSecret('SMTP_URL');
const SMTP_FROM = defineSecret('SMTP_FROM');
const APP_BASE_URL = defineSecret('APP_BASE_URL');
const HMAC_KEY = defineSecret('HMAC_KEY');
// Plain env var, not a deploy param: a param with no value in
// functions/.env makes the non-interactive CI deploy fail for ALL
// functions. The value lives in functions/.env.savetheday-2377a
// (committed; functions/.env itself is gitignored). Set to live by
// the admin on 2026-12-21.
const retentionMode = () => (process.env.PHOTO_RETENTION_MODE || 'report').trim();

const eventRef = (ownerUid: string, eventId: string) =>
  db.collection('artifacts').doc(APP_ID)
    .collection('users').doc(ownerUid)
    .collection('events').doc(eventId);
const stateRef = (ownerUid: string, eventId: string) =>
  eventRef(ownerUid, eventId).collection('privateUsage').doc('photoRetention');

function appBase(): string {
  const raw = (APP_BASE_URL.value() || '').trim();
  return /^https?:\/\//.test(raw) ? raw.replace(/\/$/, '') : 'https://savetheday.io';
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

async function isLifetime(ownerUid: string, eventId: string): Promise<boolean> {
  const snap = await db.collection('artifacts').doc(APP_ID)
    .collection('users').doc(ownerUid)
    .collection('unlocks').get();
  const unlocks = snap.docs.map((d) => {
    const mapped = mapStoredUnlock(d.data() as Record<string, unknown>);
    if (!mapped.type) mapped.type = d.id;
    return mapped;
  });
  return computeEntitlement(ownerUid, eventId, unlocks).features.lifetimeRetention === true;
}

async function loadPlan(ownerUid: string, eventId: string, weddingDate: unknown, now: number) {
  const [lifetime, stateSnap] = await Promise.all([
    isLifetime(ownerUid, eventId),
    stateRef(ownerUid, eventId).get(),
  ]);
  const state = (stateSnap.data() || {}) as RetentionState;
  return { state, plan: planRetention({ weddingDate, lifetime, state, now }) };
}

async function canManage(uid: string, ownerUid: string, eventData: Record<string, unknown>) {
  if (uid === ownerUid) return true;
  const co = Array.isArray(eventData.coOwnerUIDs) ? eventData.coOwnerUIDs : [];
  return co.includes(uid);
}

async function readEventForCaller(req: { auth?: { uid: string }; data?: unknown }) {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const { ownerUid, eventId } = (req.data || {}) as { ownerUid?: string; eventId?: string };
  if (!ownerUid || !eventId || !SAFE_ID.test(ownerUid) || !SAFE_ID.test(eventId)) {
    throw new HttpsError('invalid-argument', 'ownerUid and eventId are required.');
  }
  const snap = await eventRef(ownerUid, eventId).get();
  if (!snap.exists) throw new HttpsError('not-found', 'event not found.');
  const data = snap.data() || {};
  if (!(await canManage(req.auth.uid, ownerUid, data))) {
    throw new HttpsError('permission-denied', 'Only the couple can do this.');
  }
  return { ownerUid, eventId, data };
}

function publicStatus(plan: ReturnType<typeof planRetention>, now: number) {
  return {
    status: plan.status,
    deleteDate: plan.effectiveDeleteMs ? hktDateLabel(plan.effectiveDeleteMs) : null,
    daysLeft: plan.effectiveDeleteMs ? daysLeft(plan.effectiveDeleteMs, now) : null,
    extended: plan.extended,
    canExtend: plan.canExtend,
  };
}

export const getPhotoRetention = onCall({ region: 'us-central1', cors: true }, async (req) => {
  const { ownerUid, eventId, data } = await readEventForCaller(req);
  const now = Date.now();
  const { plan } = await loadPlan(ownerUid, eventId, data.date, now);
  return publicStatus(plan, now);
});

export const extendPhotoRetention = onCall({ region: 'us-central1', cors: true }, async (req) => {
  const { ownerUid, eventId, data } = await readEventForCaller(req);
  const now = Date.now();
  const lifetime = await isLifetime(ownerUid, eventId);
  const ref = stateRef(ownerUid, eventId);
  const plan = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const state = (snap.data() || {}) as RetentionState;
    const before = planRetention({ weddingDate: data.date, lifetime, state, now });
    if (before.status === 'deleted') throw new HttpsError('failed-precondition', '相片已經刪除咗。');
    if (before.status === 'exempt') return before;
    if (before.status === 'no-date') throw new HttpsError('failed-precondition', '請先填寫婚禮日期。');
    if (!before.canExtend) throw new HttpsError('failed-precondition', '免費延長已經用過咗。');
    const next: RetentionState = { ...state, extendedAt: now, firstNoticeAt: null, secondNoticeAt: null };
    tx.set(ref, { extendedAt: now, extendedBy: req.auth!.uid, firstNoticeAt: null, secondNoticeAt: null }, { merge: true });
    return planRetention({ weddingDate: data.date, lifetime, state: next, now });
  });
  logger.info('[photoRetention] extended', { eventId: eventId.slice(0, 8) });
  return publicStatus(plan, now);
});

async function sendNotice(
  kind: 'first' | 'second',
  ownerUid: string,
  eventId: string,
  eventName: string,
  now: number,
): Promise<boolean> {
  const ref = stateRef(ownerUid, eventId);
  const field = kind === 'first' ? 'firstNoticeAt' : 'secondNoticeAt';
  // Claim the notice first so two runs never both send it.
  const claimed = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const state = (snap.data() || {}) as RetentionState;
    if (state[field]) return false;
    tx.set(ref, { [field]: now }, { merge: true });
    return true;
  });
  if (!claimed) return false;

  // Re-plan with the claimed notice to get the date we promise.
  const { plan } = await loadPlan(ownerUid, eventId, (await eventRef(ownerUid, eventId).get()).get('date'), now);
  const deleteMs = plan.effectiveDeleteMs ?? now + FIRST_NOTICE_DAYS * DAY_MS;
  const copy = retentionEmail(kind, { eventName, deleteMs, now, canExtend: plan.canExtend, appUrl: appBase() });

  await db.collection('artifacts').doc(APP_ID)
    .collection('users').doc(ownerUid)
    .collection('notifications')
    .doc(`photo-retention_${eventId}_${kind}_${hktDateLabel(deleteMs)}`)
    .set({
      type: 'photo-retention',
      notificationVersion: 1,
      recipientUid: ownerUid,
      ownerUid,
      eventId,
      title: copy.subject,
      text: copy.text.split('\n').filter(Boolean).slice(1, 3).join(' '),
      createdAt: now,
      source: 'cron:photoRetention',
    }, { merge: true });

  let email: string | undefined;
  try {
    email = (await getAuth().getUser(ownerUid)).email || undefined;
  } catch (err) {
    logger.warn('[photoRetention] owner lookup failed', { message: (err as Error).message });
  }
  if (!email) return true;
  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1e293b;line-height:1.6;white-space:pre-line;">${escapeHtml(copy.text)}</div>`;
  const result = await sendViaSendgrid({
    smtpUrl: SMTP_URL.value(),
    from: SMTP_FROM.value() || SUPPORT_EMAIL,
    fromName: 'Save The Day',
    replyTo: SUPPORT_EMAIL,
    to: email,
    subject: copy.subject,
    text: copy.text,
    html,
  });
  if (!result.ok) logger.error('[photoRetention] email failed', { eventId: eventId.slice(0, 8), error: result.error });
  return true;
}

async function proxyDelete(ownerUid: string, eventId: string, photoDocId: string, photoUrl: string): Promise<boolean> {
  const issuedAt = Date.now();
  const deleteToken = signToken(
    { ownerUid, photoDocId, eventId, issuerUid: 'system:photo-retention', issuedAt, expiresAt: issuedAt + 5 * 60 * 1000 },
    getHmacKey(HMAC_KEY.value()),
  );
  const res = await fetch(`${appBase()}/api/photo-delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ eventId, photoUrl, photoDocId, deleteToken }),
    signal: AbortSignal.timeout(30_000),
  });
  return res.ok;
}

/** Deletes up to `budget` photos; returns how many went and whether any are left. */
async function deleteGuestPhotos(ownerUid: string, eventId: string, budget: number) {
  const snap = await eventRef(ownerUid, eventId).collection('photos').limit(budget).get();
  let deleted = 0;
  let failed = 0;
  for (const doc of snap.docs) {
    const data = doc.data();
    const url = typeof data.url === 'string' ? data.url : '';
    const thumb = typeof data.thumbnailUrl === 'string' ? data.thumbnailUrl : '';
    try {
      const ok = !url || await proxyDelete(ownerUid, eventId, doc.id, url);
      if (ok && thumb && thumb !== url) await proxyDelete(ownerUid, eventId, doc.id, thumb).catch(() => false);
      if (!ok) { failed += 1; continue; }
      await doc.ref.delete();
      deleted += 1;
    } catch (err) {
      failed += 1;
      logger.warn('[photoRetention] photo delete failed', { eventId: eventId.slice(0, 8), message: (err as Error).message });
    }
  }
  const remaining = snap.size === budget || failed > 0;
  return { deleted, failed, remaining };
}

export const dailyPhotoRetentionSweep = onSchedule(
  {
    schedule: '45 3 * * *',
    timeZone: 'Asia/Hong_Kong',
    region: 'us-central1',
    timeoutSeconds: 540,
    memory: '512MiB',
    secrets: [SMTP_URL, SMTP_FROM, APP_BASE_URL, HMAC_KEY, ...ADMIN_TELEGRAM_SECRETS],
  },
  async () => {
    const now = Date.now();
    const live = retentionMode() === 'live';
    const report: string[] = [];
    let budget = MAX_PHOTO_DELETES_PER_RUN;
    let firstSent = 0;
    let secondSent = 0;
    let photosDeleted = 0;

    let last: FirebaseFirestore.QueryDocumentSnapshot | null = null;
    for (;;) {
      let q = db.collectionGroup('events').orderBy(FieldPath.documentId()).select('date', 'name').limit(300);
      if (last) q = q.startAfter(last);
      const page = await q.get();
      if (page.empty) break;
      last = page.docs[page.docs.length - 1];

      for (const doc of page.docs) {
        const parts = doc.ref.path.split('/');
        // artifacts/{appId}/users/{ownerUid}/events/{eventId}
        if (parts.length !== 6 || parts[0] !== 'artifacts' || parts[1] !== APP_ID || parts[2] !== 'users') continue;
        const ownerUid = parts[3];
        const eventId = doc.id;
        const weddingMs = parseWeddingDateMs(doc.get('date'));
        if (weddingMs === null) continue;
        // Cheap pre-filter: nothing happens before 30 days ahead of month 24.
        if (now < addMonthsHkt(weddingMs, RETENTION_MONTHS) - FIRST_NOTICE_DAYS * DAY_MS) continue;

        const name = String(doc.get('name') || '你的婚禮').slice(0, 80);
        try {
          const { plan } = await loadPlan(ownerUid, eventId, doc.get('date'), now);
          if (plan.action === 'none') continue;
          const tag = `${eventId.slice(0, 6)}「${name.slice(0, 20)}」`;
          if (!live) {
            const photos = (await eventRef(ownerUid, eventId).collection('photos').count().get()).data().count;
            const at = plan.action === 'send-first-notice'
              ? Math.max(plan.effectiveDeleteMs ?? 0, now + FIRST_NOTICE_DAYS * DAY_MS)
              : plan.effectiveDeleteMs;
            report.push(`${tag} ${plan.action} · ${photos} 張 · 最早 ${at ? hktDateLabel(at) : '?'} 刪`);
            continue;
          }
          if (plan.action === 'send-first-notice') {
            if (await sendNotice('first', ownerUid, eventId, name, now)) firstSent += 1;
          } else if (plan.action === 'send-second-notice') {
            if (await sendNotice('second', ownerUid, eventId, name, now)) secondSent += 1;
          } else if (plan.action === 'delete' && budget > 0) {
            const r = await deleteGuestPhotos(ownerUid, eventId, budget);
            budget -= r.deleted + r.failed;
            photosDeleted += r.deleted;
            if (!r.remaining) await stateRef(ownerUid, eventId).set({ deletedAt: now }, { merge: true });
            report.push(`${tag} 刪咗 ${r.deleted} 張${r.failed ? `，失敗 ${r.failed}` : ''}${r.remaining ? '（未完，聽日繼續）' : ''}`);
          }
        } catch (err) {
          logger.error('[photoRetention] event failed', { eventId: eventId.slice(0, 8), message: (err as Error).message });
          report.push(`${eventId.slice(0, 6)} 出錯：${(err as Error).message.slice(0, 80)}`);
        }
      }
      if (page.size < 300) break;
    }

    logger.info('[photoRetention] done', { live, firstSent, secondSent, photosDeleted, lines: report.length });
    if (report.length || firstSent || secondSent) {
      const head = live
        ? `📸 相片保存（正式）：第一次通知 ${firstSent}，第二次通知 ${secondSent}，刪咗 ${photosDeleted} 張相`
        : '📸 相片保存（試跑，冇發 email、冇刪相）— 正式模式會做：';
      await sendAdminTelegram([head, ...report.slice(0, 40)].join('\n'));
    }
  },
);
