/** Tells a merchant that their application was approved. */

import { getAuth } from 'firebase-admin/auth';
import { sendViaSendgrid } from './sendgridMailer';

const SITE = 'https://savetheday.io';
/** Replies land in Admin → support mail. */
const REPLY_TO = 'support@savetheday.io';

/** sent, failed, or skipped when there is nobody to email. */
export type ApprovalEmailResult = 'sent' | 'failed' | 'no-account';

/** True only when an application becomes public, not when a suspension is lifted. */
export function isNewApproval(before: unknown, after: unknown): boolean {
  return after === 'approved' && (before === 'pending' || before === 'rejected');
}

/**
 * True when this change should send the email. `approvalEmail` on the merchant
 * record remembers an earlier send, so one that goes back to pending and is
 * approved again is not emailed twice. A failed send may be tried again.
 */
export function shouldSendApproval(
  before: { status?: unknown; approvalEmail?: unknown },
  after: unknown,
): boolean {
  const last = (before.approvalEmail as { status?: unknown } | undefined)?.status;
  return isNewApproval(before.status, after) && last !== 'sent' && last !== 'sending';
}

/** The merchant's public page. src/lib/vendorPageUrl.js reads the same path. */
export function vendorPageUrl(vendorUid: string): string {
  return `${SITE}/shop/${encodeURIComponent(vendorUid)}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** The wording was approved by the product owner on 2026-12-27. Do not edit it without asking. */
export function approvalEmail(
  vendorName: unknown,
  pageUrl: string,
): { subject: string; text: string; html: string } {
  const name = (typeof vendorName === 'string' ? vendorName.replace(/\s+/g, ' ').trim() : '') || '商戶';
  const url = escapeHtml(pageUrl);
  const p = (body: string) => `<p style="margin:0 0 16px;">${body}</p>`;
  const link = (href: string, label: string) => `<a href="${href}" style="color:#047857;">${label}</a>`;
  return {
    subject: '你嘅 Save The Day 商戶專頁已經公開 🎉',
    text: [
      `你好 ${name}，`,
      '好消息，你嘅 Save The Day 商戶專頁已經通過審批並正式公開：',
      pageUrl,
      `你可以登入 Save The Day（${SITE}），隨時查看同回覆新人傳嚟嘅訊息，亦可以更新專頁資料、作品同服務內容，令新人更容易了解你哋。`,
      '如果登入或者使用上有任何問題，歡迎直接回覆呢封電郵，或者喺 Instagram 聯絡 @savetheday.hk，我哋會盡快幫你。',
      '多謝你加入 Save The Day，期待同你一齊幫新人籌備婚禮！',
      'Save The Day 團隊',
    ].join('\n\n'),
    html: `<!doctype html><html lang="zh-Hant-HK"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#ffffff;">
<div style="font-family:-apple-system,BlinkMacSystemFont,'PingFang HK','Microsoft JhengHei','Segoe UI',sans-serif;font-size:16px;line-height:1.7;max-width:520px;margin:0 auto;padding:24px;color:#1e293b;">
${p(`你好 ${escapeHtml(name)}，`)}
${p('好消息，你嘅 Save The Day 商戶專頁已經通過審批並正式公開：')}
<p style="margin:0 0 16px;word-break:break-all;">${link(url, url)}</p>
${p(`你可以${link(SITE, '登入 Save The Day')}，隨時查看同回覆新人傳嚟嘅訊息，亦可以更新專頁資料、作品同服務內容，令新人更容易了解你哋。`)}
${p(`如果登入或者使用上有任何問題，歡迎直接回覆呢封電郵，或者喺 Instagram 聯絡 ${link('https://www.instagram.com/savetheday.hk/', '@savetheday.hk')}，我哋會盡快幫你。`)}
${p('多謝你加入 Save The Day，期待同你一齊幫新人籌備婚禮！')}
${p('Save The Day 團隊')}
</div></body></html>`,
  };
}

/** Never throws: the approval is already saved when this runs. */
export async function sendApprovalEmail(
  uid: string,
  vendorName: unknown,
  mail: { smtpUrl: string; from: string },
): Promise<ApprovalEmailResult> {
  let email: string | undefined;
  try {
    email = (await getAuth().getUser(uid)).email;
  } catch (err) {
    // Listings we imported have no account until the merchant claims them.
    if ((err as { code?: string }).code === 'auth/user-not-found') return 'no-account';
    console.error('[vendorApproval] account lookup failed', uid, (err as Error).message);
    return 'failed';
  }
  if (!email) return 'no-account';
  // Cloud Logging adds the time. The merchant's address stays out of the log.
  const logFailure = (reason: unknown, statusCode?: number) =>
    console.error('[vendorApproval] email failed', { uid, vendorName, statusCode, reason });
  try {
    const result = await sendViaSendgrid({
      smtpUrl: mail.smtpUrl,
      from: mail.from || 'no-reply@savetheday.io',
      fromName: 'Save The Day',
      replyTo: REPLY_TO,
      to: email,
      ...approvalEmail(vendorName, vendorPageUrl(uid)),
    });
    if (result.ok) return 'sent';
    logFailure(result.error, result.statusCode);
  } catch (err) {
    logFailure((err as Error).message);
  }
  return 'failed';
}
