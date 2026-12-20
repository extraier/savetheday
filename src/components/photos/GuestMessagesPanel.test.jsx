import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GuestMessagesPanel } from './GuestMessagesPanel';

afterEach(cleanup);

const guests = [
  { id: 'g1', name: '示範甲', guestMessage: '舊留言', guestMessageUpdatedAt: 1 },
  { id: 'g2', name: '示範乙', group: '同事', guestMessage: '新留言', guestMessageUpdatedAt: 2, guestMessageHidden: true },
  { id: 'g3', name: '示範丙', guestMessage: '  ' },
];

describe('GuestMessagesPanel', () => {
  it('lists messages newest first and hides or shows one', async () => {
    const onSetHidden = vi.fn(async () => {});
    render(<GuestMessagesPanel guests={guests} onSetHidden={onSetHidden} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('新留言');
    expect(items[0]).toHaveTextContent('示範乙（同事） · 已隱藏');
    fireEvent.click(screen.getByRole('button', { name: '顯示' }));
    await waitFor(() => expect(onSetHidden).toHaveBeenCalledWith('g2', false));
    fireEvent.click(screen.getByRole('button', { name: '隱藏' }));
    await waitFor(() => expect(onSetHidden).toHaveBeenCalledWith('g1', true));
  });

  it('says when there are none', () => {
    render(<GuestMessagesPanel guests={[]} onSetHidden={vi.fn()} />);
    expect(screen.getByText('暫時未有嘉賓寫心意')).toBeInTheDocument();
  });
});
