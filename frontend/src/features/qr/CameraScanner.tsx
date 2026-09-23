import { useEffect, useRef, useState } from 'react';

interface Props {
  onScan: (text: string) => void;
  /** Ignore the same code seen again within this window (a camera sees a QR many times per second). */
  cooldownMs?: number;
}

/** Live camera QR reader. The library is loaded on demand, so the check-in page stays light until you switch the camera on. */
export function CameraScanner({ onScan, cooldownMs = 3000 }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef(onScan);
  cb.current = onScan;
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);

  useEffect(() => {
    let scanner: { start: () => Promise<void>; stop: () => void; destroy: () => void } | null = null;
    let cancelled = false;
    const seen = new Map<string, number>();

    (async () => {
      try {
        const { default: QrScanner } = await import('qr-scanner');
        if (cancelled || !video.current) return;
        if (!(await QrScanner.hasCamera())) throw new Error('No camera found on this device.');
        scanner = new QrScanner(
          video.current,
          (r) => {
            const now = Date.now();
            if ((seen.get(r.data) ?? 0) + cooldownMs > now) return;
            seen.set(r.data, now);
            cb.current(r.data);
          },
          { returnDetailedScanResult: true, preferredCamera: 'environment', maxScansPerSecond: 8, highlightScanRegion: true },
        );
        await scanner.start();
        if (!cancelled) setStarting(false);
      } catch (e) {
        if (cancelled) return;
        const msg = e instanceof Error ? e.message : String(e);
        setError(/denied|permission|NotAllowed/i.test(msg) ? 'Camera access was blocked. Allow it in the browser settings, or use the code box below.' : msg || 'Could not start the camera.');
        setStarting(false);
      }
    })();

    return () => { cancelled = true; scanner?.stop(); scanner?.destroy(); };
  }, [cooldownMs]);

  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-black">
      <video ref={video} className="size-full object-cover" playsInline muted aria-label="Camera view" />
      {starting && !error && <p className="absolute inset-0 grid place-items-center text-sm text-white/80">Starting camera…</p>}
      {error && <p role="alert" className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white">{error}</p>}
    </div>
  );
}
