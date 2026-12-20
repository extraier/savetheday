import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../../lib/firebase', () => ({ db: {}, auth: {}, appId: 'demo', storage: {}, functions: {} }));
const { HelperPhotoUpload } = await import('./HelperPhotoUpload');
const { STORAGE_QUOTA_EXCEEDED } = await import('../../lib/uploadToNas');

afterEach(cleanup);

const user = { uid: 'h1', displayName: 'Sample Helper' };
const file = (name) => new File(['x'], name, { type: 'image/jpeg' });

describe('HelperPhotoUpload', () => {
  it('uploads each picked file to the right wedding', async () => {
    const upload = vi.fn().mockResolvedValue(undefined);
    const toast = vi.fn();
    render(<HelperPhotoUpload ownerUid="o1" eventId="e1" user={user} onShowToast={toast} upload={upload} />);
    fireEvent.change(screen.getByLabelText('揀相片上載'), { target: { files: [file('a.jpg'), file('b.jpg')] } });
    await waitFor(() => expect(toast).toHaveBeenCalledWith('📸 已上載 2 張相，新人相片牆會見到'));
    expect(upload).toHaveBeenCalledTimes(2);
    expect(upload.mock.calls[0][0]).toMatchObject({ ownerUid: 'o1', eventId: 'e1', user });
  });

  it('stops when the album is full', async () => {
    const full = Object.assign(new Error('full'), { code: STORAGE_QUOTA_EXCEEDED });
    const upload = vi.fn().mockRejectedValue(full);
    const toast = vi.fn();
    render(<HelperPhotoUpload ownerUid="o1" eventId="e1" user={user} onShowToast={toast} upload={upload} />);
    fireEvent.change(screen.getByLabelText('揀相片上載'), { target: { files: [file('a.jpg'), file('b.jpg')] } });
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
    expect(upload).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls[0][0]).toMatch(/相簿空間已滿/);
  });
});
