import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { renderQrDataUrl, useQrDataUrl } from './useQrDataUrl';

describe('local QR drawing', () => {
  it('draws a PNG data URL without any network request', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const url = await renderQrDataUrl('https://savetheday.io/?o=a&e=b&g=c', {
      color: '#0f172a',
      width: 200,
    });
    expect(url).toMatch(/^data:image\/png;base64,/);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('rejects empty text', async () => {
    await expect(renderQrDataUrl('')).rejects.toThrow();
  });

  it('hook returns empty for no text and a data URL once drawn', async () => {
    const { result, rerender } = renderHook(({ t }) => useQrDataUrl(t), {
      initialProps: { t: '' },
    });
    expect(result.current).toBe('');
    rerender({ t: 'https://savetheday.io/?o=a&e=b&g=c' });
    await waitFor(() => expect(result.current).toMatch(/^data:image\/png/));
  });
});
