import { describe, it, expect, vi, beforeEach } from 'vitest';

const { sendMail, close, createTransport, sgSend } = vi.hoisted(() => {
  const sendMail = vi.fn();
  const close = vi.fn();
  return { sendMail, close, createTransport: vi.fn(() => ({ sendMail, close })), sgSend: vi.fn() };
});
vi.mock('nodemailer', () => ({ createTransport }));
vi.mock('@sendgrid/mail', () => ({ setApiKey: vi.fn(), send: sgSend }));

import { isMailConfigured, sendViaSendgrid, smtpRelayUrl, smtpStatusToHttp } from '../src/sendgridMailer';

const RELAY = 'smtp://login123%40smtp-brevo.com:xsmtpsib-test@smtp-relay.brevo.com:587';
const base = {
  smtpUrl: RELAY,
  from: 'no-reply@example.com\n',
  to: 'guest@example.com',
  subject: 'Hello',
  html: '<img src="cid:invitation-qr-0">',
  attachments: [{ filename: 'qr.png', content: Buffer.from('png'), type: 'image/png', disposition: 'inline' as const, cid: 'invitation-qr-0' }],
};

beforeEach(() => { sendMail.mockReset(); close.mockReset(); createTransport.mockClear(); sgSend.mockReset(); });

describe('smtpRelayUrl', () => {
  it('accepts a relay URL and leaves SendGrid keys to the API path', () => {
    expect(smtpRelayUrl(RELAY)?.hostname).toBe('smtp-relay.brevo.com');
    expect(smtpRelayUrl('smtps://apikey:SG.abc.def@smtp.sendgrid.net:465')).toBeNull();
    expect(smtpRelayUrl('smtp://smtp-relay.brevo.com:587')).toBeNull();
    expect(smtpRelayUrl('https://x:y@host')).toBeNull();
    expect(smtpRelayUrl(undefined)).toBeNull();
    expect(smtpRelayUrl(RELAY + '\n')?.port).toBe('587');
  });
});

describe('isMailConfigured', () => {
  it('accepts a relay login or a SendGrid key, and nothing else', () => {
    expect(isMailConfigured(RELAY)).toBe(true);
    expect(isMailConfigured('smtps://apikey:SG.abc.def@smtp.sendgrid.net:465')).toBe(true);
    expect(isMailConfigured('smtp://smtp-relay.brevo.com:587')).toBe(false);
    expect(isMailConfigured('')).toBe(false);
    expect(isMailConfigured(undefined)).toBe(false);
  });
});

describe('smtpStatusToHttp', () => {
  it('maps SMTP replies to the codes the mail screens use', () => {
    expect(smtpStatusToHttp(535)).toBe(401);
    expect(smtpStatusToHttp(undefined, 'EAUTH')).toBe(401);
    expect(smtpStatusToHttp(421)).toBe(429);
    expect(smtpStatusToHttp(550)).toBe(400);
    expect(smtpStatusToHttp(554)).toBe(403);
    expect(smtpStatusToHttp(undefined, 'ECONNECTION')).toBeUndefined();
  });
});

describe('sendViaSendgrid over an SMTP relay', () => {
  it('logs in with the decoded login and keeps inline QR images', async () => {
    sendMail.mockResolvedValue({ messageId: 'x' });
    const r = await sendViaSendgrid(base);
    expect(r).toEqual({ ok: true, sent: true });
    expect(sgSend).not.toHaveBeenCalled();
    const opts = createTransport.mock.calls[0][0] as { host: string; port: number; secure: boolean; auth: { user: string } };
    expect(opts).toMatchObject({ host: 'smtp-relay.brevo.com', port: 587, secure: false });
    expect(opts.auth.user).toBe('login123@smtp-brevo.com');
    const mail = sendMail.mock.calls[0][0];
    expect(mail.from).toEqual({ name: 'Save The Day', address: 'no-reply@example.com' });
    expect(mail.attachments[0]).toMatchObject({ cid: 'invitation-qr-0', contentType: 'image/png', contentDisposition: 'inline' });
    expect(close).toHaveBeenCalled();
  });

  it('reports a refused login as 401 and not uncertain', async () => {
    sendMail.mockRejectedValue(Object.assign(new Error('Invalid login'), { code: 'EAUTH', responseCode: 535 }));
    const r = await sendViaSendgrid(base);
    expect(r).toMatchObject({ ok: false, sent: false, statusCode: 401, uncertain: false });
  });

  it('marks a break after the message was handed over as uncertain', async () => {
    sendMail.mockRejectedValue(Object.assign(new Error('socket closed'), { code: 'ESOCKET', command: 'DATA' }));
    const r = await sendViaSendgrid(base);
    expect(r).toMatchObject({ ok: false, uncertain: true, statusCode: undefined });
  });

  it('a connection failure is a service failure, not uncertain', async () => {
    sendMail.mockRejectedValue(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNECTION', command: 'CONN' }));
    const r = await sendViaSendgrid(base);
    expect(r).toMatchObject({ ok: false, uncertain: false, statusCode: undefined });
  });
});
