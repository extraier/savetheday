// Draws QR codes inside the browser with the bundled `qrcode`
// package, so guest links are never sent to a third-party QR
// service. The package is loaded on first use to keep it out of
// the main bundle.
import { useEffect, useState } from 'react';

export const QR_DEFAULTS = Object.freeze({
  color: '#000000',
  width: 320,
});

export async function renderQrDataUrl(text, { color, width } = {}) {
  if (!text) throw new Error('renderQrDataUrl: text is required');
  const mod = await import('qrcode');
  const QRCode = mod.default || mod;
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: width || QR_DEFAULTS.width,
    color: { dark: color || QR_DEFAULTS.color, light: '#ffffff' },
  });
}

/**
 * Returns a `data:image/png;base64,…` QR for `text`, or '' while it
 * is being drawn (or when `text` is empty / drawing failed).
 */
export function useQrDataUrl(text, { color, width } = {}) {
  const [dataUrl, setDataUrl] = useState('');
  useEffect(() => {
    let cancelled = false;
    setDataUrl('');
    if (!text) return undefined;
    renderQrDataUrl(text, { color, width })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch((e) => {
        console.error('[qr] render failed', e);
      });
    return () => {
      cancelled = true;
    };
  }, [text, color, width]);
  return dataUrl;
}
