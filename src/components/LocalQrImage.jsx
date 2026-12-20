import { useQrDataUrl } from '../lib/useQrDataUrl';

// QR <img> drawn in the browser (no third-party QR service).
// Shows a same-size blank box while the code is being drawn.
export function LocalQrImage({ text, color, width = 320, alt, className = '', style }) {
  const src = useQrDataUrl(text, { color, width });
  if (!src) {
    return (
      <div
        className={`bg-slate-100 animate-pulse ${className}`}
        style={style}
        role="img"
        aria-label={alt}
        aria-busy="true"
      />
    );
  }
  return <img src={src} alt={alt} className={className} style={style} />;
}
