import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../../lib/firebaseFn', () => ({ callFirebaseFn: vi.fn() }));
vi.mock('../../lib/nativeShell', () => ({ isAndroidApp: () => false }));

import { PhotoRetentionBanner } from './PhotoRetentionBanner';

const status = (over = {}) => ({
  result: { status: 'notice', deleteDate: '2026-03-10', daysLeft: 30, extended: false, canExtend: true, ...over },
});

describe('PhotoRetentionBanner', () => {
  it('stays hidden while deletion is far away or the wedding is exempt', async () => {
    const callFn = vi.fn().mockResolvedValue(status({ status: 'kept', daysLeft: 200 }));
    const { container, rerender } = render(<PhotoRetentionBanner ownerUid="o" eventId="e" callFn={callFn} />);
    await waitFor(() => expect(callFn).toHaveBeenCalled());
    expect(container.textContent).toBe('');
    const exempt = vi.fn().mockResolvedValue(status({ status: 'exempt', daysLeft: null }));
    rerender(<PhotoRetentionBanner ownerUid="o" eventId="e2" callFn={exempt} />);
    await waitFor(() => expect(exempt).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });

  it('shows the date and extends once', async () => {
    const callFn = vi.fn(async (name) => (name === 'getPhotoRetention'
      ? status()
      : status({ status: 'kept', deleteDate: '2027-03-10', daysLeft: 395, extended: true, canExtend: false })));
    const toast = vi.fn();
    render(<PhotoRetentionBanner ownerUid="o" eventId="e" callFn={callFn} onShowToast={toast} onUpgrade={() => {}} />);
    expect(await screen.findByText(/2026-03-10/)).toBeTruthy();
    expect(screen.getByText('永久存檔')).toBeTruthy();
    fireEvent.click(screen.getByText(/免費延長 12 個月/));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining('2027-03-10')));
    expect(callFn).toHaveBeenCalledWith('extendPhotoRetention', { ownerUid: 'o', eventId: 'e' });
  });

  it('hides the extend button once used', async () => {
    const callFn = vi.fn().mockResolvedValue(status({ canExtend: false, extended: true, daysLeft: 7 }));
    render(<PhotoRetentionBanner ownerUid="o" eventId="e" callFn={callFn} />);
    expect(await screen.findByText(/仲有 7 日/)).toBeTruthy();
    expect(screen.queryByText(/免費延長/)).toBeNull();
  });
});
