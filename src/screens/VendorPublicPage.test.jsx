import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import VendorPublicPage from './VendorPublicPage';
import { normalizeLiveVendor } from '../lib/vendorPure';

const raw = {
  status: 'approved', name: '示範花店', category: 'florist', description: '花球同場地佈置',
  portfolio: ['https://x/1.jpg', 'https://x/2.jpg'], contact: { phone: '00000000', email: 'shop@example.com' },
};

afterEach(cleanup);

describe('VendorPublicPage', () => {
  it('shows an approved merchant without their contact details', async () => {
    const { container } = render(<VendorPublicPage vendorId="u1" load={async (id) => normalizeLiveVendor(id, raw)} />);
    expect(await screen.findByRole('heading', { name: '示範花店' })).toBeInTheDocument();
    expect(screen.getAllByRole('img')).toHaveLength(2);
    expect(container.textContent).not.toMatch(/00000000|shop@example/);
  });

  it('hides a merchant who is not approved', async () => {
    render(<VendorPublicPage vendorId="u1" load={async (id) => normalizeLiveVendor(id, { ...raw, status: 'pending' })} />);
    expect(await screen.findByText(/搵唔到呢個商戶專頁/)).toBeInTheDocument();
    expect(screen.queryByText('示範花店')).toBeNull();
  });

  it('can retry when offline', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(normalizeLiveVendor('u1', raw));
    render(<VendorPublicPage vendorId="u1" load={load} />);
    fireEvent.click(await screen.findByRole('button', { name: '再試' }));
    expect(await screen.findByRole('heading', { name: '示範花店' })).toBeInTheDocument();
  });
});
