import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const calls = vi.hoisted(() => ({ log: [], fail: false }));
vi.mock('../lib/firebase', () => ({ functions: {}, db: {}, auth: {}, appId: 'demo' }));
vi.mock('firebase/functions', () => ({
  httpsCallable: (_f, name) => async (data) => {
    calls.log.push([name, data]);
    if (calls.fail) throw new Error('設定未能儲存');
    return { data: { ok: true } };
  },
}));

import { ReceptionAllergySetting } from './ReceptionAllergySetting';

const event = { id: 'e1', ownerUid: 'u1', receptionCanSeeAllergies: false };

describe('ReceptionAllergySetting', () => {
  it('ticks after a save even though the event prop is a stale snapshot', async () => {
    calls.fail = false;
    const onToast = vi.fn();
    render(<ReceptionAllergySetting currentUser={{ uid: 'u1' }} currentEvent={event} onToast={onToast} />);
    const box = screen.getByRole('checkbox');
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    await waitFor(() => expect(box.checked).toBe(true));
    expect(calls.log.at(-1)).toEqual(['setReceptionAllergyVisibility', { ownerUid: 'u1', eventId: 'e1', enabled: true }]);
    fireEvent.click(box);
    await waitFor(() => expect(box.checked).toBe(false));
  });

  it('stays as it was when the save fails', async () => {
    calls.fail = true;
    const onToast = vi.fn();
    render(<ReceptionAllergySetting currentUser={{ uid: 'u1' }} currentEvent={event} onToast={onToast} />);
    const box = screen.getByRole('checkbox');
    fireEvent.click(box);
    await waitFor(() => expect(onToast).toHaveBeenCalledWith('設定未能儲存'));
    expect(box.checked).toBe(false);
  });
});
