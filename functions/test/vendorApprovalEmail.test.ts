import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUser = vi.fn();
const send = vi.fn();
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ getUser }) }));
vi.mock('../src/sendgridMailer', () => ({ sendViaSendgrid: (input: unknown) => send(input) }));

import { approvalEmail, isNewApproval, sendApprovalEmail } from '../src/vendorApprovalEmail';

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

  it('escapes the merchant name and keeps the subject on one line', () => {
    const { subject, html } = approvalEmail('A <b>\r\nBcc: x');
    expect(subject).not.toMatch(/[\r\n]/);
    expect(html).toContain('A &lt;b&gt; Bcc: x');
    expect(approvalEmail(undefined).subject).toContain('你嘅商戶');
  });

  it('sends to the account email', async () => {
    expect(await sendApprovalEmail('u1', '花店', mail)).toBe('sent');
    expect(send.mock.calls[0][0]).toMatchObject({ to: 'shop@example.com', smtpUrl: 'smtp' });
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
