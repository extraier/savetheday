/**
 * Merchant plans, Firestore side.
 *
 *   vendorPlans/{vendorUid}   payments and dates; the merchant and admins read it
 *   vendors/{vendorUid}.planTier   the one public field: free | pro | premium
 *   artifacts/{app}/platform/vendorPlans   { open, launchedAt } master switch
 *
 * While the switch is off no merchant has a planTier, and a missing
 * planTier means no limits anywhere. Money is collected outside the app.
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue, type DocumentSnapshot } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { sendViaSendgrid } from './sendgridMailer';
import {
  DAY_MS,
  parseDay,
  reminderDue,
  resolvePlan,
  trialEnd,
  trialEnquiries,
  trialStart,
  TRIAL_ENQUIRIES,
  type Payment,
  type PlanView,
} from './vendorPlan.pure';

const APP_ID = 'savetheday-production';
const SWITCH_PATH = `artifacts/${APP_ID}/platform/vendorPlans`;

const millis = (v: unknown): number | null =>
  typeof (v as { toMillis?: unknown })?.toMillis === 'function'
    ? (v as { toMillis: () => number }).toMillis()
    : typeof v === 'number'
      ? v
      : null;

/** Claimed or self-registered. Imported listings nobody owns have no plan. */
function ownedSince(snap: DocumentSnapshot): number | null {
  if (snap.get('signupStatus') !== 'claimed' && snap.get('ownerUid') !== snap.id) return null;
  return millis(snap.get('claimedAt')) ?? millis(snap.get('createdAt')) ?? 0;
}

async function launchedAt(): Promise<number | null> {
  const snap = await getFirestore().doc(SWITCH_PATH).get();
  return snap.get('open') === true ? millis(snap.get('launchedAt')) : null;
}

/** When couples first wrote to this merchant, from the trial start on. */
async function enquiryTimes(uid: string, start: number): Promise<number[]> {
  const threads = await getFirestore()
    .collection(`artifacts/${APP_ID}/vendorInquiries`)
    .where('vendorUid', '==', uid)
    .select('createdAt', 'coupleUid')
    .get();
  const recent = threads.docs
    .map((d) => ({ d, at: millis(d.get('createdAt')) ?? 0 }))
    .filter(({ d, at }) => at >= start && d.get('coupleUid') !== uid)
    .sort((a, b) => a.at - b.at);
  const times: number[] = [];
  for (const { d, at } of recent) {
    // A chat the merchant opened counts only once the couple has written.
    const wrote = await d.ref.collection('messages').where('senderRole', '==', 'couple').limit(1).get();
    if (!wrote.empty) times.push(at);
    if (times.length >= TRIAL_ENQUIRIES) break;
  }
  return times;
}

/** Recompute one merchant, optionally changing the payments first. */
async function refreshPlan(
  uid: string,
  launch: number,
  now: number,
  { change, canRemind = false }: { change?: (payments: Payment[]) => Payment[]; canRemind?: boolean } = {},
): Promise<(PlanView & { remind: boolean }) | null> {
  const db = getFirestore();
  const vendorRef = db.collection('vendors').doc(uid);
  const planRef = db.collection('vendorPlans').doc(uid);
  const [vendorNow, planNow] = await Promise.all([vendorRef.get(), planRef.get()]);
  const owned = vendorNow.exists ? ownedSince(vendorNow) : null;
  if (owned === null) return null;
  const start = trialStart(owned, launch);
  const enough = ((planNow.get('trialEnquiries') as number[] | undefined) || []).length >= TRIAL_ENQUIRIES;
  const found = enough ? [] : await enquiryTimes(uid, start);
  return db.runTransaction(async (tx) => {
    const [vendor, plan] = await Promise.all([tx.get(vendorRef), tx.get(planRef)]);
    const since = vendor.exists ? ownedSince(vendor) : null;
    if (since === null) return null;
    const before = (plan.get('payments') as Payment[] | undefined) || [];
    const payments = change ? change(before) : before;
    const enquiries = trialEnquiries((plan.get('trialEnquiries') as number[] | undefined) || [], found, start);
    const view = resolvePlan(payments, trialEnd(start, enquiries), now);
    const remind = canRemind && reminderDue(view, plan.get('remindedFor'), now);
    tx.set(
      planRef,
      {
        ...view,
        payments,
        trialStartedAt: start,
        trialEnquiries: enquiries,
        ...(remind ? { remindedFor: view.coveredUntil } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    if (vendor.get('planTier') !== view.tier) tx.update(vendorRef, { planTier: view.tier });
    return { ...view, remind };
  });
}

async function remindByEmail(
  uid: string,
  view: PlanView,
  mail: { smtpUrl: string; from: string },
): Promise<void> {
  const email = (await getAuth().getUser(uid)).email;
  if (!email || view.coveredUntil === null) return;
  const day = new Intl.DateTimeFormat('zh-HK', {
    timeZone: 'Asia/Hong_Kong',
    dateStyle: 'long',
  }).format(view.coveredUntil - 1);
  const what = view.status === 'trial' ? '免費試用期' : '商戶計劃';
  const result = await sendViaSendgrid({
    smtpUrl: mail.smtpUrl,
    from: mail.from || 'no-reply@savetheday.io',
    fromName: 'Save The Day',
    to: email,
    subject: `你嘅${what}將於 ${day} 完結`,
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1e293b;">
  <h2 style="margin:0 0 12px;">你嘅${what}將於 ${day} 完結</h2>
  <p style="line-height:1.6;">之後會自動轉為永久免費嘅基本版，唔會自動收費。你嘅檔案同作品集會完整保留。基本版會顯示頭 5 項作品，每月可報價 3 次。</p>
  <p style="line-height:1.6;">想繼續使用現有功能，可以登入商戶版查看計劃。</p>
  <p style="margin:24px 0;"><a href="https://savetheday.io" style="display:inline-block;padding:12px 24px;background:#e11d48;color:#fff;text-decoration:none;border-radius:10px;font-weight:700;">登入商戶版</a></p>
  <p style="font-size:12px;color:#64748b;">Save The Day · savetheday.io</p>
</div>`,
  });
  if (!result.ok) console.error('[vendorPlan] reminder failed', uid, result.error);
}

/** Daily, and when the switch is turned on. No mail settings, no emails. */
export async function syncVendorPlans(
  now: number,
  mail?: { smtpUrl: string; from: string },
): Promise<number> {
  const launch = await launchedAt();
  if (launch === null) return 0;
  const vendors = await getFirestore()
    .collection('vendors')
    .select('signupStatus', 'ownerUid', 'claimedAt', 'createdAt')
    .get();
  let synced = 0;
  for (const v of vendors.docs) {
    if (ownedSince(v) === null) continue;
    try {
      const view = await refreshPlan(v.id, launch, now, { canRemind: !!mail });
      synced += 1;
      if (view?.remind && mail) await remindByEmail(v.id, view, mail);
    } catch (err) {
      console.warn('[vendorPlan] sync failed for', v.id, (err as Error).message);
    }
  }
  return synced;
}

async function clearPlanTiers(): Promise<void> {
  const db = getFirestore();
  const snap = await db.collection('vendors').where('planTier', 'in', ['free', 'pro', 'premium']).select().get();
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = db.batch();
    snap.docs.slice(i, i + 400).forEach((d) => batch.update(d.ref, { planTier: FieldValue.delete() }));
    await batch.commit();
  }
}

export const adminVendorPlan = onCall(
  { cors: true, region: 'us-central1', timeoutSeconds: 300 },
  async (req) => {
    if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    if (req.auth.token.admin !== true) throw new HttpsError('permission-denied', 'Admin only.');
    const adminUid = req.auth.uid;
    const data = (req.data || {}) as Record<string, unknown>;
    const now = Date.now();
    const switchRef = getFirestore().doc(SWITCH_PATH);

    if (data.action === 'open' || data.action === 'close') {
      const open = data.action === 'open';
      const before = await switchRef.get();
      await switchRef.set(
        {
          open,
          // Kept from the first launch, so off and on again is not a new trial.
          launchedAt: before.get('launchedAt') ?? (open ? now : null),
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: adminUid,
        },
        { merge: true },
      );
      if (!open) await clearPlanTiers();
      return { ok: true, synced: open ? await syncVendorPlans(now) : 0 };
    }

    const uid = typeof data.vendorUid === 'string' ? data.vendorUid.trim() : '';
    if (!uid || uid.includes('/')) throw new HttpsError('invalid-argument', 'vendorUid is required.');
    const launch = await launchedAt();
    if (launch === null) throw new HttpsError('failed-precondition', '商戶收費未開啟。');

    let change: (payments: Payment[]) => Payment[];
    if (data.action === 'record') {
      const { tier, months, amount, id } = data;
      const receivedAt = parseDay(data.receivedOn);
      const note = typeof data.note === 'string' ? data.note.trim() : '';
      if (tier !== 'pro' && tier !== 'premium') throw new HttpsError('invalid-argument', '請選擇計劃。');
      if (!Number.isInteger(months) || (months as number) < 1 || (months as number) > 24) {
        throw new HttpsError('invalid-argument', '月數要係 1 至 24。');
      }
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0 || amount > 100000) {
        throw new HttpsError('invalid-argument', '金額唔正確。');
      }
      if (receivedAt === null || receivedAt > now || receivedAt < now - 90 * DAY_MS) {
        throw new HttpsError('invalid-argument', '收款日期要係過去 90 日內。');
      }
      if (note.length > 200) throw new HttpsError('invalid-argument', '備註最多 200 字。');
      // The form makes the id, so a double tap or retry records one payment.
      if (typeof id !== 'string' || !/^[\w-]{8,64}$/.test(id)) {
        throw new HttpsError('invalid-argument', 'id is required.');
      }
      const payment: Payment = {
        id, tier, months: months as number, amount, receivedAt, recordedAt: now, recordedBy: adminUid,
        ...(note ? { note } : {}),
      };
      change = (list) => (list.some((p) => p.id === id) ? list : [...list, payment]);
    } else if (data.action === 'void') {
      change = (list) => {
        if (!list.some((p) => p.id === data.paymentId)) {
          throw new HttpsError('not-found', '搵唔到呢筆付款。');
        }
        return list.map((p) => (p.id === data.paymentId ? { ...p, voided: true } : p));
      };
    } else {
      throw new HttpsError('invalid-argument', 'Unknown action.');
    }
    const view = await refreshPlan(uid, launch, now, { change });
    if (!view) throw new HttpsError('failed-precondition', '呢個商戶未認領檔案，未可以記錄付款。');
    return { ok: true, tier: view.tier };
  },
);
