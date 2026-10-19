import { useEffect, useMemo, useState } from 'react';
import { EditorContext } from '@/features/public-event/blocks/BlockFrame';
import { PublicEventView } from '@/features/public-event/PublicEventView';
import type { PublicEvent } from '@/features/public-event/public.api';
import { BRIDGE, isBridgeMessage, type ToFrame, type ToParent } from './bridge';

/**
 * The page the editor shows in its canvas. It holds no data of its own: the editor sends the draft page as a message,
 * and clicks are sent back as selections. Running inside an iframe means phone and tablet widths use the real
 * responsive layout, exactly as a visitor's device would.
 */
export function BuilderFrame() {
  const [data, setData] = useState<PublicEvent | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent || !isBridgeMessage(e.data)) return;
      const m = e.data as ToFrame;
      if (m.type === 'draft') setData(m.data);
      if (m.type === 'select') {
        setSelected(m.id);
        if (m.scroll && m.id) requestAnimationFrame(() => {
          const el = m.id === 'hero' ? document.getElementById('top') : document.querySelector(`[data-block-id="${CSS.escape(m.id!)}"]`);
          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    };
    window.addEventListener('message', onMessage);
    const hello: ToParent = { source: BRIDGE, type: 'ready' };
    window.parent.postMessage(hello, window.location.origin);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const bridge = useMemo(() => ({
    selectedId: selected,
    onSelect: (id: string) => { setSelected(id); const m: ToParent = { source: BRIDGE, type: 'select', id }; window.parent.postMessage(m, window.location.origin); },
  }), [selected]);

  if (!data) return <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">Loading preview…</div>;
  return <EditorContext.Provider value={bridge}><PublicEventView data={data} preview /></EditorContext.Provider>;
}
