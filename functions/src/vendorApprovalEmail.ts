/** Tells a merchant that their application was approved. */

import { getAuth } from 'firebase-admin/auth';
import { sendViaSendgrid } from './sendgridMailer';

/** sent, failed, or skipped when there is nobody to email. */
export type ApprovalEmailResult = 'sent' | 'failed' | 'no-account';

/** True only when an application becomes public, not when a suspension is lifted. */
export function isNewApproval(before: unknown, after: unknown): boolean {
  return after === 'approved' && (before === 'pending' || before === 'rejected');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function approvalEmail(vendorName: unknown): { subject: string; text: string; html: string } {
  const name = (typeof vendorName === 'string' ? vendorName.replace(/\s+/g, ' ').trim() : '') || '你嘅商戶';
  const subject = `「${name}」已通過審批，專頁已公開`;
  const steps = [
    '用申請時嘅電郵登入 savetheday.io，去商戶接單大堂。如果仍然見到「審批中」，請登出再登入。',
    '睇下有冇新人查詢，同埋可以報價嘅服務要求。',
    '檢查專頁資料。第一張作品相就係封面，揀張橫相效果最好。',
  ];
  return {
    subject,
    text: [
      `${name}，你好：`,
      '',
      '你嘅商戶申請已經通過。新人而家可以喺商戶指南搵到你，同直接傳訊息畀你。',
      '',
      ...steps.map((step, i) => `${i + 1}. ${step}`),
      '',
      '登入：https://savetheday.io',
      '教學：https://savetheday.io/for-vendors',
      '有問題請電郵 support@savetheday.io',
      '',
      'Save The Day',
    ].join('\n'),
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1e293b;">
  <h2 style="margin:0 0 12px;">你嘅專頁已經公開</h2>
  <p style="line-height:1.6;">${escapeHtml(name)}，你好：你嘅商戶申請已經通過。新人而家可以喺商戶指南搵到你，同直接傳訊息畀你。</p>
  <ol style="line-height:1.6;padding-left:20px;">${steps.map((step) => `<li style="margin:8px 0;">${step}</li>`).join('')}</ol>
  <p style="margin:24px 0;"><a href="https://savetheday.io" style="display:inline-block;padding:12px 24px;background:#047857;color:#fff;text-decoration:none;border-radius:10px;font-weight:700;">登入商戶版</a></p>
  <p style="line-height:1.6;"><a href="https://savetheday.io/for-vendors" style="color:#047857;">睇返教學</a>。有問題請電郵 <a href="mailto:support@savetheday.io" style="color:#047857;">support@savetheday.io</a>。</p>
  <p style="font-size:12px;color:#64748b;">Save The Day · savetheday.io</p>
</div>`,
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
  try {
    const result = await sendViaSendgrid({
      smtpUrl: mail.smtpUrl,
      from: mail.from || 'no-reply@savetheday.io',
      fromName: 'Save The Day',
      to: email,
      ...approvalEmail(vendorName),
    });
    if (result.ok) return 'sent';
    console.error('[vendorApproval] email failed', uid, result.error);
  } catch (err) {
    console.error('[vendorApproval] email failed', uid, (err as Error).message);
  }
  return 'failed';
}
