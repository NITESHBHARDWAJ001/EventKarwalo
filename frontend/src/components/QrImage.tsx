import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';

/**
 * Renders an opaque token as a QR code. Black on white with a quiet zone (scanners need the contrast
 * and the margin), regardless of the surrounding theme.
 */
export function QrImage({ value, size = 220, label }: { value: string; size?: number; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ref.current) return;
    setFailed(false);
    QRCode.toCanvas(ref.current, value, { width: size, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } })
      .catch(() => setFailed(true));
  }, [value, size]);

  if (failed) return <p role="alert" className="text-sm text-destructive">Could not draw the QR code.</p>;
  return <canvas ref={ref} role="img" aria-label={label} width={size} height={size} className="rounded-lg border bg-white" style={{ width: size, height: size }} />;
}

/** PNG data URL for printing. */
export const qrDataUrl = (value: string, size = 480) => QRCode.toDataURL(value, { width: size, margin: 2, errorCorrectionLevel: 'M' });
