import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const calls = vi.hoisted(() => ({ log: [] }));
vi.mock('../../lib/firebase', () => ({ functions: {}, db: {}, auth: {}, appId: 'demo' }));
vi.mock('firebase/functions', () => ({
  httpsCallable: (_f, name) => async (data) => {
    calls.log.push([name, data]);
    return { data: { ok: true, token: data.action === 'create' ? 'T'.repeat(32) : null } };
  },
}));
const { VenueLinkCard } = await import('./VenueLinkCard');

afterEach(() => { cleanup(); calls.log.length = 0; });

describe('VenueLinkCard', () => {
  it('makes a link, then cancels it', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<VenueLinkCard ownerUid="o1" eventId="e1" />);
    fireEvent.click(screen.getByRole('button', { name: /開投影連結/ }));
    await waitFor(() => expect(screen.getByTestId('venue-url')).toHaveTextContent(`?venue-screen=${'T'.repeat(32)}`));
    expect(calls.log[0]).toEqual(['setVenueLink', { ownerUid: 'o1', eventId: 'e1', action: 'create', theme: 'classic' }]);
    fireEvent.click(screen.getByRole('button', { name: /取消連結/ }));
    await waitFor(() => expect(screen.queryByTestId('venue-url')).toBeNull());
    expect(calls.log[1][1].action).toBe('revoke');
  });

  it('changes the colour on the same link', async () => {
    render(<VenueLinkCard ownerUid="o1" eventId="e1" initialToken={'T'.repeat(32)} />);
    fireEvent.click(screen.getByRole('button', { name: /粉紅/ }));
    await waitFor(() => expect(calls.log[0]).toEqual(['setVenueLink', { ownerUid: 'o1', eventId: 'e1', action: 'theme', theme: 'pink' }]));
    expect(screen.getByRole('button', { name: /粉紅/ })).toHaveAttribute('aria-pressed', 'true');
  });
});
