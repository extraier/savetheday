import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUser = vi.fn();
const send = vi.fn();
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ getUser }) }));
vi.mock('../src/sendgridMailer', () => ({ sendViaSendgrid: (input: unknown) => send(input) }));

import { approvalEmail, isNewApproval, sendApprovalEmail, shouldSendApproval, vendorPageUrl } from '../src/vendorApprovalEmail';

const mail = { smtpUrl: 'smtp', from: 'from@example.com' };

describe('merchant approval email', () => {
  beforeEach(() => {
    getUser.mockReset().mockResolvedValue({ email: 'shop@example.com' });
    send.mockReset().mockResolvedValue({ ok: true });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('is for a new approval only', () => {
    expect(isNewApproval('pending', 'approved')).toBe(true);
    expect(isNewApproval('rejected', 'approved')).toBe(true);
    expect(isNewApproval('approved', 'approved')).toBe(false);
    expect(isNewApproval('suspended', 'approved')).toBe(false);
    expect(isNewApproval(undefined, 'approved')).toBe(false);
    expect(isNewApproval('pending', undefined)).toBe(false);
    expect(isNewApproval('pending', 'rejected')).toBe(false);
  });

  it('is sent once, and may be retried only after a failure', () => {
    const go = (last?: string, status = 'pending') =>
      shouldSendApproval({ status, ...(last ? { approvalEmail: { status: last } } : {}) }, 'approved');
    expect(go()).toBe(true);
    expect(go('failed')).toBe(true);
    expect(go('no-account')).toBe(true);
    expect(go('sent')).toBe(false);
    expect(go('sending')).toBe(false);
    expect(go(undefined, 'approved')).toBe(false);
  });

  it('uses the approved wording with the name and page link', () => {
    const url = vendorPageUrl('u1');
    const { subject, text, html } = approvalEmail('花店', url);
    expect(url).toBe('https://savetheday.io/shop/u1');
    expect(subject).toBe('你嘅 Save The Day 商戶專頁已經公開 🎉');
    expect(text).toContain('你好 花店，');
    expect(text).toContain(`\n\n${url}\n\n`);
    expect(html).toContain(`href="${url}"`);
    expect(text + html).not.toMatch(/\{\{|undefined/);
  });

  it('escapes the merchant name', () => {
    expect(approvalEmail('A <b>\r\nBcc: x', 'https://x').html).toContain('A &lt;b&gt; Bcc: x');
    expect(approvalEmail(undefined, 'https://x').text).toContain('你好 商戶，');
  });

  it('sends to the account email', async () => {
    expect(await sendApprovalEmail('u1', '花店', mail)).toBe('sent');
    expect(send.mock.calls[0][0]).toMatchObject({ to: 'shop@example.com', smtpUrl: 'smtp', replyTo: 'support@savetheday.io' });
  });

  it('skips listings with no account, and reports failures without throwing', async () => {
    getUser.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'auth/user-not-found' }));
    expect(await sendApprovalEmail('u1', '花店', mail)).toBe('no-account');
    getUser.mockResolvedValueOnce({});
    expect(await sendApprovalEmail('u1', '花店', mail)).toBe('no-account');
    expect(send).not.toHaveBeenCalled();
    send.mockResolvedValueOnce({ ok: false, error: 'no' });
    expect(await sendApprovalEmail('u1', '花店', mail)).toBe('failed');
    send.mockRejectedValueOnce(new Error('down'));
    expect(await sendApprovalEmail('u1', '花店', mail)).toBe('failed');
  });
});
