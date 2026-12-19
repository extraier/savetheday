import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const desk = vi.hoisted(() => ({ findGuestIdsByPhone: vi.fn(), recordCashGift: vi.fn() }));
vi.mock('qr-scanner', () => ({ default: class { static hasCamera() { return Promise.resolve(false); } start() { return Promise.resolve(); } stop() {} destroy() {} } }));
vi.mock('../lib/successChime', () => ({ playSuccessChime: () => {} }));
vi.mock('../lib/checkInDesk', async (importOriginal) => ({ ...(await importOriginal()), ...desk }));

import { ReceptionScanner } from './ReceptionScanner';
import { cashGiftCents, tableAttendance } from '../lib/checkInDesk';

const guests = [
  { id: 'a', guestId: 'G-A', name: '陳大文', tableNumber: '1', hasAttended: false },
  { id: 'b', guestId: 'G-B', name: '李小明', tableNumber: '1', hasAttended: true },
  { id: 'c', guestId: 'G-C', name: '張三', tableNumber: '10', hasAttended: false },
  { id: 'd', guestId: 'G-D', name: '唔嚟', tableNumber: '2', rsvpStatus: 'declined' },
  { id: 'e', guestId: 'G-E', name: '即場', hasAttended: true, source: 'walk-in' },
];

beforeEach(() => {
  desk.findGuestIdsByPhone.mockReset().mockResolvedValue(['c']);
  desk.recordCashGift.mockReset().mockResolvedValue({ ok: true });
});
afterEach(() => cleanup());

function show(props = {}) {
  const onManualCheckIn = vi.fn().mockResolvedValue({ ok: true });
  render(
    <ReceptionScanner
      eventGuests={guests}
      ownerUid="owner"
      eventId="wedding"
      onCheckIn={onManualCheckIn}
      onManualCheckIn={onManualCheckIn}
      {...props}
    />,
  );
  return { onManualCheckIn };
}

describe('desk helpers', () => {
  it('counts arrived / expected per table, skipping guests who declined', () => {
    const { rows, arrived, expected, percent } = tableAttendance(guests);
    expect(rows).toEqual([
      { table: '1', arrived: 1, expected: 2 },
      { table: '10', arrived: 0, expected: 1 },
      { table: '未分配', arrived: 1, expected: 1 },
    ]);
    expect([arrived, expected, percent]).toEqual([2, 4, 50]);
  });

  it('reads whole dollars typed at the desk', () => {
    expect(cashGiftCents('1,000')).toBe(100000);
    expect(cashGiftCents('$888')).toBe(88800);
    expect(cashGiftCents('10.5')).toBeNull();
    expect(cashGiftCents('0')).toBeNull();
    expect(cashGiftCents('200000')).toBeNull();
  });
});

describe('check-in desk', () => {
  it('finds a guest by phone digits through the server and checks them in', async () => {
    const { onManualCheckIn } = show();
    fireEvent.click(screen.getByRole('button', { name: /改用手動賓客名單/ }));
    fireEvent.change(screen.getByPlaceholderText('輸入姓名 / 電話 / 賓客編號 / 桌號...'), { target: { value: '9123 4567' } });
    await waitFor(() => expect(desk.findGuestIdsByPhone).toHaveBeenCalledWith({ ownerUid: 'owner', eventId: 'wedding', query: '91234567' }));
    fireEvent.click(await screen.findByRole('button', { name: /張三/ }));
    await waitFor(() => expect(onManualCheckIn).toHaveBeenCalledWith(expect.objectContaining({ id: 'c' })));
  });

  it('offers to record cash right after check-in when allowed', async () => {
    show({ canRecordGift: true });
    fireEvent.click(screen.getByRole('button', { name: /改用手動賓客名單/ }));
    fireEvent.change(screen.getByPlaceholderText('輸入姓名 / 電話 / 賓客編號 / 桌號...'), { target: { value: '陳大文' } });
    fireEvent.click(screen.getByRole('button', { name: /陳大文/ }));
    const amount = await screen.findByLabelText('金額（港幣）');
    fireEvent.change(amount, { target: { value: '1,000' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '記錄' })); });
    expect(desk.recordCashGift).toHaveBeenCalledWith({ ownerUid: 'owner', eventId: 'wedding', guestId: 'a', amountCents: 100000 });
    expect(await screen.findByText(/已記錄 \$1,000/)).toBeInTheDocument();
  });

  it('never shows the gift step to a helper without permission', async () => {
    show({ canRecordGift: false });
    fireEvent.click(screen.getByRole('button', { name: /改用手動賓客名單/ }));
    fireEvent.change(screen.getByPlaceholderText('輸入姓名 / 電話 / 賓客編號 / 桌號...'), { target: { value: '陳大文' } });
    fireEvent.click(screen.getByRole('button', { name: /陳大文/ }));
    await waitFor(() => expect(screen.getByText('✓ 報到成功')).toBeInTheDocument());
    expect(screen.queryByLabelText('金額（港幣）')).toBeNull();
  });

  it('shows live per-table attendance', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /每枱出席/ }));
    expect(screen.getByText('2/4 位 · 50%')).toBeInTheDocument();
    expect(screen.getByText('第 10 枱')).toBeInTheDocument();
  });
});
