import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PublicEvent } from '@/features/public-event/public.api';
import { BRIDGE, isBridgeMessage, type ToFrame, type ToParent } from './bridge';

export type Device = 'desktop' | 'tablet' | 'phone';
/** The width each device is drawn at, in CSS pixels. A wider device than the space available is scaled down to fit. */
export const DEVICE_WIDTH: Record<Device, number> = { desktop: 1280, tablet: 820, phone: 390 };

/**
 * The live page, in an iframe drawn at the chosen device's real width (so its responsive layout is the real one) and
 * scaled to fit. Draft changes and selections are sent in as messages.
 */
export function CanvasFrame({ data, selectedId, scrollRequest, device, onSelect }: {
  data: PublicEvent | null; selectedId: string | null; scrollRequest: { id: string | null; n: number }; device: Device; onSelect: (id: string) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const latest = useRef({ data, selectedId });
  latest.current = { data, selectedId };

  const send = (m: ToFrame) => frame.current?.contentWindow?.postMessage(m, window.location.origin);

  useLayoutEffect(() => {
    const el = area.current; if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow || !isBridgeMessage(e.data)) return;
      const m = e.data as ToParent;
      if (m.type === 'ready') {
        setReady(true);
        if (latest.current.data) send({ source: BRIDGE, type: 'draft', data: latest.current.data });
        send({ source: BRIDGE, type: 'select', id: latest.current.selectedId, scroll: false });
      }
      if (m.type === 'select') onSelect(m.id);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onSelect]);

  useEffect(() => { if (ready && data) send({ source: BRIDGE, type: 'draft', data }); }, [ready, data]);
  // Any selection highlights the block; only a click in the outline (a scroll request) also scrolls the page to it.
  useEffect(() => { if (ready) send({ source: BRIDGE, type: 'select', id: selectedId, scroll: false }); }, [ready, selectedId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ready && scrollRequest.n > 0) send({ source: BRIDGE, type: 'select', id: scrollRequest.id, scroll: true }); }, [ready, scrollRequest.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const designWidth = DEVICE_WIDTH[device];
  const pad = 24;
  const scale = box.w > 0 ? Math.min(1, (box.w - pad) / designWidth) : 1;
  const shownWidth = designWidth * scale;

  return (
    <div ref={area} className="flex h-full justify-center overflow-hidden bg-muted/60 py-3">
      <div className="h-full overflow-hidden rounded-xl border bg-background shadow-lg" style={{ width: shownWidth }}>
        <iframe
          ref={frame} src="/builder-frame" title={`Page preview, ${device}`} className="block border-0"
          style={{ width: designWidth, height: scale > 0 ? (box.h - 24) / scale : '100%', transform: `scale(${scale})`, transformOrigin: 'top left' }}
        />
      </div>
    </div>
  );
}
