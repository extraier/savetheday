import { afterEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../lib/firebase', () => ({ functions: {} }));
const { AdminSignups } = await import('./AdminSignups');
afterEach(cleanup);

const c = (day, week, month, total) => ({ day: { now: day, before: 0 }, week: { now: week, before: 1 }, month: { now: month, before: 2 }, total });
const stats = {
  couples: c(3, 11, 42, 120), vendors: c(1, 5, 9, 31), complete: true, at: 0,
  recent: [{ uid: 'a', kind: 'couple', name: null, email: 'a@example.com', status: null, at: 2 }, { uid: 'b', kind: 'vendor', name: '示範花店', email: 'b@example.com', status: 'pending', at: 1 }],
};

it('shows both kinds and filters the latest accounts', async () => {
  render(<AdminSignups load={async () => stats} />);
  expect(await screen.findByRole('row', { name: /^商戶/ })).toHaveTextContent(/1.*5.*9.*31/);
  fireEvent.change(screen.getByLabelText('顯示'), { target: { value: 'vendor' } });
  expect(screen.getByText('示範花店')).toBeInTheDocument();
  expect(screen.getByText(/等批核/)).toBeInTheDocument();
  expect(screen.queryByText('a@example.com')).toBeNull();
});

it('says so when the numbers cannot load', async () => {
  render(<AdminSignups load={async () => { throw new Error('x'); }} />);
  expect(await screen.findByRole('alert')).toBeInTheDocument();
});
