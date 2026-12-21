/**
 * Admin Telegram alerts. When a couple submits something only the
 * admin can approve (an IG/FB post for a free unlock, or a payment
 * receipt), or a merchant applies to join, send a short message to the
 * admin's Telegram chat.
 *
 * Both values are Secret Manager secrets set by the admin:
 *   TELEGRAM_ALERT_BOT_TOKEN — the bot that sends
 *   TELEGRAM_ALERT_CHAT_ID   — the admin's chat with that bot
 * Best effort: a failed send is logged and never blocks the submission.
 */

import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions/v2';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import {
  paymentReceiptAlert,
  socialProofAlert,
  vendorApplicationAlert,
} from './adminAlerts.pure';

if (getApps().length === 0) initializeApp();

const BOT_TOKEN = defineSecret('TELEGRAM_ALERT_BOT_TOKEN');
const CHAT_ID = defineSecret('TELEGRAM_ALERT_CHAT_ID');

async function eventName(appId: string, uid: string, eventId: unknown): Promise<string> {
  if (typeof eventId !== 'string' || !eventId || eventId.includes('/')) return '';
  try {
    const snap = await getFirestore().doc(`artifacts/${appId}/users/${uid}/events/${eventId}`).get();
    const name = snap.get('name');
    return typeof name === 'string' ? name.slice(0, 80) : '';
  } catch {
    return '';
  }
}

export const ADMIN_TELEGRAM_SECRETS = [BOT_TOKEN, CHAT_ID];

/** Best-effort message to the admin's Telegram chat. Callers must list ADMIN_TELEGRAM_SECRETS. */
export async function sendAdminTelegram(text: string): Promise<void> {
  return send(text);
}

async function send(text: string): Promise<void> {
  const token = BOT_TOKEN.value().trim();
  const chatId = CHAT_ID.value().trim();
  if (!token || !chatId) return;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
    });
    if (!res.ok) logger.warn('[adminAlerts] telegram send failed', { status: res.status });
  } catch (err) {
    logger.warn('[adminAlerts] telegram send error', { message: (err as Error)?.message });
  }
}

const options = (document: string) => ({
  document,
  region: 'us-central1',
  secrets: [BOT_TOKEN, CHAT_ID],
});

export const onSocialProofSubmitted = onDocumentCreated(
  options('artifacts/{appId}/users/{uid}/socialProofs/{proofId}'),
  async (event) => {
    const proof = event.data?.data();
    if (!proof || proof.status !== 'pending') return;
    const name = await eventName(event.params.appId, event.params.uid, proof.eventId);
    await send(socialProofAlert(proof, name));
  },
);

export const onPaymentReceiptSubmitted = onDocumentCreated(
  options('artifacts/{appId}/users/{uid}/paymentReceipts/{receiptId}'),
  async (event) => {
    const receipt = event.data?.data();
    if (!receipt || receipt.status !== 'pending') return;
    const name = await eventName(event.params.appId, event.params.uid, receipt.eventId);
    await send(paymentReceiptAlert(receipt, name));
  },
);

// New merchant application. applyAsVendor and claimAndApplyAsVendor both
// create vendors/{uid} with status 'pending'; admin seed imports have no
// status and so do not alert. Created-only, so edits never re-alert.
export const onVendorApplicationSubmitted = onDocumentCreated(
  options('vendors/{vendorUid}'),
  async (event) => {
    const vendor = event.data?.data();
    if (!vendor || vendor.status !== 'pending') return;
    await send(vendorApplicationAlert(vendor));
  },
);
