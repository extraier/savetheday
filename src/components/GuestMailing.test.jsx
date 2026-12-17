import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const calls = vi.hoisted(() => ({ handlers: {}, log: [] }));
vi.mock('../lib/firebase', () => ({ functions: {}, db: {}, auth: {}, appId: 'demo' }));
vi.mock('firebase/functions', () => ({
  httpsCallable: (_f, name) => async (data) => {
    calls.log.push([name, data]);
    return { data: await calls.handlers[name](data) };
  },
}));

import { GuestMailing, WhatsappDialog } from './GuestMailing';
import { inviteState, whatsappUrl } from '../lib/guestMailing';

const people = (n) => Array.from({ length: n }, (_, i) => ({ guestDocId: `g${i}`, name: `示範${i}`, email: `g${i}@example.com`, people: 1 }));
const sends = () => calls.log.filter(([name]) => name === 'sendGuestEmails').map(([, data]) => data.guestDocIds);

beforeEach(() => {
  calls.log.length = 0;
  calls.handlers = {
    previewGuestEmails: () => ({ recipients: people(45), skipped: { noEmail: 2, already: 0 }, unrecordedSends: false }),
    sendGuestEmails: ({ guestDocIds }) => ({ results: guestDocIds.map((guestDocId) => ({ guestDocId, status: 'sent' })) }),
    createGuestShareLink: () => ({ url: 'https://demo.test/?o=o&e=e&g=G1&token=abc.def' }),
  };
});
afterEach(() => cleanup());

describe('one-click sending', () => {
  const open = async () => {
    render(<GuestMailing ownerUid="o" eventId="e" rsvpOpen />);
    fireEvent.click(screen.getByRole('button', { name: /一鍵寄出喜帖/ }));
    await screen.findByText(/會寄出 \d+ 封電郵/);
  };

  it('shows the exact count, sends nothing before confirming, then sends each guest once', async () => {
    await open();
    expect(screen.getByText('會寄出 45 封電郵')).toBeInTheDocument();
    expect(screen.getByText('2 位冇電郵，可以用 WhatsApp 發送')).toBeInTheDocument();
    expect(sends()).toEqual([]);
    fireEvent.click(screen.getByRole('checkbox', { name: /示範0/ }));
    fireEvent.click(screen.getByRole('button', { name: '寄出 44 封電郵' }));
    expect(await screen.findByText('已寄出 44 封')).toBeInTheDocument();
    expect(sends().map((ids) => ids.length)).toEqual([20, 20, 4]);
    expect(new Set(sends().flat()).size).toBe(44);
    expect(sends().flat()).not.toContain('g0');
    expect(screen.queryByRole('button', { name: /封電郵$/ })).toBeNull();
  });

  it('stops and says so when a call fails halfway', async () => {
    let n = 0;
    const ok = calls.handlers.sendGuestEmails;
    calls.handlers.sendGuestEmails = (data) => { n += 1; if (n === 2) throw new Error('offline'); return ok(data); };
    await open();
    fireEvent.click(screen.getByRole('button', { name: '寄出 45 封電郵' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('唔會重複寄');
    expect(screen.getByText('已寄出 20 封')).toBeInTheDocument();
    expect(sends()).toHaveLength(2);
  });

  it('stops and blames the mail service, not the address, when the service refuses', async () => {
    calls.handlers.sendGuestEmails = ({ guestDocIds }) => ({
      results: [{ guestDocId: guestDocIds[0], status: 'failed' }], serviceError: '401',
    });
    await open();
    fireEvent.click(screen.getByRole('button', { name: '寄出 45 封電郵' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('錯誤編號：401');
    expect(screen.queryByText(/請檢查電郵地址/)).toBeNull();
    expect(sends()).toHaveLength(1);
  });

  it('warns when earlier sends were never recorded', async () => {
    const preview = calls.handlers.previewGuestEmails;
    calls.handlers.previewGuestEmails = () => ({ ...preview(), unrecordedSends: true });
    await open();
    expect(screen.getByText(/系統當時冇記低/)).toBeInTheDocument();
  });

  it('offers reminders only while RSVP is open', () => {
    render(<GuestMailing ownerUid="o" eventId="e" rsvpOpen={false} />);
    expect(screen.queryByRole('button', { name: /提醒未回覆/ })).toBeNull();
  });
});

describe('WhatsApp', () => {
  it('opens a chat with this guest, carrying their own link', async () => {
    const onOpened = vi.fn();
    const guest = { id: 'g1', name: '示範甲', phone: '9123 4567' };
    render(<WhatsappDialog guest={guest} ownerUid="o" eventId="e" eventName="示範婚禮" rsvpOpen onOpened={onOpened} onClose={() => {}} />);
    const link = await screen.findByRole('link', { name: '打開 WhatsApp' });
    const url = new URL(link.href);
    expect(url.origin + url.pathname).toBe('https://wa.me/85291234567');
    expect(url.searchParams.get('text')).toContain('https://demo.test/?o=o&e=e&g=G1&token=abc.def');
    expect(calls.log[0]).toEqual(['createGuestShareLink', { ownerUid: 'o', eventId: 'e', guestDocId: 'g1' }]);
    fireEvent.click(link);
    expect(onOpened).toHaveBeenCalledWith(guest);
  });

  it('handles overseas and missing numbers', () => {
    expect(whatsappUrl('+44 7700 900123', 'x')).toBe('https://wa.me/447700900123?text=x');
    expect(whatsappUrl('+852 9123 4567', 'x')).toBe('https://wa.me/85291234567?text=x');
    expect(whatsappUrl('', 'x')).toBe('https://wa.me/?text=x');
  });

  it('labels each invitation', () => {
    expect(inviteState({ inviteStatus: 'sent', linkOpenedAt: 1 }).label).toBe('已打開喜帖');
    expect(inviteState({ inviteStatus: 'unknown' }).label).toBe('寄出未確定');
    expect(inviteState({})).toBeNull();
  });
});
