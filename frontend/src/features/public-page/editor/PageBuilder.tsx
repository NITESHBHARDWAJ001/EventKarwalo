import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Monitor, Redo2, Smartphone, Tablet, Undo2 } from 'lucide-react';
import { ApiError } from '@/api/client';
import { ErrorState, FullScreenLoader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useEvent } from '@/features/events/events.api';
import { isEventBlock, type BlockType } from '@/features/public-event/blocks/block-meta';
import type { PublicEvent } from '@/features/public-event/public.api';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session.store';
import type { ThemeConfig, ThemeOverride } from '@/theme/theme.schema';
import { previewDraft, usePageSnapshot, useSavePage, type BlockConfig } from '../public-page.api';
import { CanvasFrame, type Device } from './CanvasFrame';
import { BlockInspector } from './inspector/BlockInspector';
import type { InspectorCtx } from './inspector/context';
import { HeroInspector, PageInspector } from './inspector/PageInspectors';
import { buildPayload, blocksOf, duplicateBlock, insertBlock, makeBlock, patchBlock, removeBlock, type Draft, type Selection } from './model';
import { OutlinePanel } from './OutlinePanel';
import { useBuilder } from './useBuilder';

/** Turns the API's validation details into something an organizer can act on. */
function explain(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Something went wrong. Please try again.';
  const d = e.details as Record<string, string[] | string> | undefined;
  const first = d && Object.values(d).flat()[0];
  return typeof first === 'string' ? `${e.message}: ${first}` : e.message;
}

/** Re-renders the page from the unsaved draft, a moment after the last change. A draft the server refuses keeps the last good preview. */
function useDraftPreview(orgId: string, eventId: string, draft: Draft, enabled: boolean) {
  const [state, setState] = useState<{ data: PublicEvent | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const seq = useRef(0);
  const body = useMemo(() => JSON.stringify({ config: buildPayload(draft), theme: draft.theme, coverImageUrl: draft.cover }), [draft]);
  useEffect(() => {
    if (!enabled) return;
    const mine = ++seq.current;
    setState((s) => ({ ...s, loading: true }));
    const t = setTimeout(() => {
      const b = JSON.parse(body) as { config: ReturnType<typeof buildPayload>; theme: ThemeOverride; coverImageUrl: string | null };
      previewDraft(orgId, eventId, b)
        .then((data) => { if (seq.current === mine) setState({ data, error: null, loading: false }); })
        .catch((e) => { if (seq.current === mine) setState((s) => ({ ...s, error: explain(e), loading: false })); });
    }, 350);
    return () => clearTimeout(t);
  }, [body, enabled, orgId, eventId]);
  return state;
}

const DEVICES: { id: Device; label: string; icon: typeof Monitor }[] = [{ id: 'desktop', label: 'Desktop', icon: Monitor }, { id: 'tablet', label: 'Tablet', icon: Tablet }, { id: 'phone', label: 'Phone', icon: Smartphone }];

export function PageBuilder() {
  const { orgSlug, eventId = '' } = useParams();
  const org = useSession((s) => s.me?.organizations.find((o) => o.slug === orgSlug));
  const snap = usePageSnapshot(org?.id ?? '', eventId);
  const eventQ = useEvent(org?.id ?? '', eventId);
  if (!org) return <ErrorState message="Organization not found." />;
  if (snap.isPending || eventQ.isPending) return <FullScreenLoader />;
  if (snap.isError) return <ErrorState message={explain(snap.error)} onRetry={() => void snap.refetch()} />;
  if (eventQ.isError) return <ErrorState message={explain(eventQ.error)} onRetry={() => void eventQ.refetch()} />;
  return <Builder orgId={org.id} orgSlug={org.slug} eventId={eventId} snapshot={snap.data} eventName={eventQ.data.event.name} />;
}

function Builder({ orgId, orgSlug, eventId, snapshot, eventName }: { orgId: string; orgSlug: string; eventId: string; snapshot: NonNullable<ReturnType<typeof usePageSnapshot>['data']>; eventName: string }) {
  const save = useSavePage(orgId, eventId, snapshot.slug);
  const initial = useMemo<Draft>(() => ({ config: { ...structuredClone(snapshot.config), blocks: structuredClone(snapshot.blocks) }, theme: structuredClone(snapshot.themeOverride), cover: snapshot.coverImageUrl }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const b = useBuilder(initial);
  const { draft } = b;
  const [selection, setSelection] = useState<Selection>({ kind: 'page' });
  const [scrollTo, setScrollTo] = useState({ id: null as string | null, n: 0 });
  const [device, setDevice] = useState<Device>('desktop');
  const [pane, setPane] = useState<'outline' | 'preview' | 'settings'>('preview');
  const [message, setMessage] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const preview = useDraftPreview(orgId, eventId, draft, true);
  const blocks = blocksOf(draft);

  const theme = useMemo(() => ({ ...snapshot.theme, ...draft.theme }) as ThemeConfig, [snapshot.theme, draft.theme]);
  const selectedId = selection.kind === 'block' ? selection.id : selection.kind === 'hero' ? 'hero' : null;
  const isPublished = ['PUBLISHED', 'LIVE', 'COMPLETED'].includes(snapshot.status);
  const note = () => setMessage(null);

  const select = useCallback((s: Selection, scroll = false) => {
    setSelection(s);
    if (scroll) setScrollTo((t) => ({ id: s.kind === 'block' ? s.id : s.kind === 'hero' ? 'hero' : null, n: t.n + 1 }));
  }, []);
  const fromCanvas = useCallback((id: string) => { setSelection(id === 'hero' ? { kind: 'hero' } : { kind: 'block', id }); setPane('settings'); }, []);

  // ---- changes
  const setBlocks = (fn: (list: BlockConfig[]) => BlockConfig[], coalesce?: string) => { note(); b.update((d) => ({ ...d, config: { ...d.config, blocks: fn(d.config.blocks ?? []) } }), coalesce ? { coalesce } : undefined); };
  const ctx: InspectorCtx = {
    draft, orgId, orgSlug, eventId, eventName, eventStartsAt: preview.data?.event.startsAt ?? null, forms: snapshot.forms, theme,
    hasSavedTheme: Object.keys(snapshot.themeOverride).length > 0,
    setConfig: (fn, coalesce) => { note(); b.update((d) => ({ ...d, config: fn(d.config) }), coalesce ? { coalesce } : undefined); },
    setBlock: (id, patch, coalesce) => setBlocks((l) => patchBlock(l, id, patch), coalesce),
    setTheme: (patch) => { note(); b.update((d) => ({ ...d, theme: { ...d.theme, ...patch } }), { coalesce: `theme-${Object.keys(patch).join()}` }); },
    setCover: (url) => { note(); b.update((d) => ({ ...d, cover: url })); },
    resetTheme: async () => {
      try { await save.mutateAsync({ theme: 'reset' }); b.update((d) => ({ ...d, theme: {} })); b.markSaved(); setMessage({ tone: 'ok', text: 'Colours reset to the organization default' }); } catch (e) { setMessage({ tone: 'err', text: explain(e) }); }
    },
    replaceConfig: (c) => { note(); b.update((d) => ({ ...d, config: c })); },
  };

  const add = (type: BlockType) => {
    const block = makeBlock(type);
    setBlocks((l) => insertBlock(l, block, selection.kind === 'block' ? selection.id : null));
    select({ kind: 'block', id: block.id }, true); setPane('settings');
  };
  const duplicate = (id: string) => { const r = duplicateBlock(blocks, id); if (r.newId) { setBlocks(() => r.blocks); select({ kind: 'block', id: r.newId }, true); } };
  const remove = (id: string) => { setBlocks((l) => removeBlock(l, id)); if (selection.kind === 'block' && selection.id === id) setSelection({ kind: 'page' }); };
  const toggle = (id: string) => setBlocks((l) => l.map((x) => (x.id === id ? { ...x, hidden: x.hidden ? undefined : true } : x)));

  const onSave = async () => {
    setMessage(null);
    try {
      await save.mutateAsync({
        config: buildPayload(draft),
        theme: Object.keys(draft.theme).length ? draft.theme : undefined,
        coverImageUrl: draft.cover !== snapshot.coverImageUrl ? draft.cover : undefined,
      });
      b.markSaved();
      setMessage({ tone: 'ok', text: 'Saved' });
    } catch (e) { setMessage({ tone: 'err', text: explain(e) }); }
  };

  // Keyboard: Ctrl/Cmd+S saves, Ctrl/Cmd+Z undoes, Shift+Ctrl/Cmd+Z (or Y) redoes. Inside a text field the browser's own undo is left alone.
  const onSaveRef = useRef(onSave); onSaveRef.current = onSave;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey; if (!mod) return;
      const typing = (e.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable="true"]');
      if (e.key.toLowerCase() === 's') { e.preventDefault(); void onSaveRef.current(); }
      else if (!typing && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) b.redo(); else b.undo(); }
      else if (!typing && e.key.toLowerCase() === 'y') { e.preventDefault(); b.redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [b.undo, b.redo]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!b.dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [b.dirty]);

  const selectedBlock = selection.kind === 'block' ? blocks.find((x) => x.id === selection.id) : undefined;
  const inspector = selection.kind === 'hero' ? <HeroInspector ctx={ctx} /> : selectedBlock ? <BlockInspector key={selectedBlock.id} block={selectedBlock} ctx={ctx} /> : <PageInspector ctx={ctx} />;
  const back = `/o/${orgSlug}/events/${eventId}/public-page`;

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-3 py-2">
        <Button variant="ghost" size="sm" render={<Link to={back} />} nativeButton={false}><ArrowLeft /> <span className="hidden sm:inline">Back</span></Button>
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{eventName}</p><p className="truncate text-xs text-muted-foreground">Page builder</p></div>
        <div className="hidden items-center gap-1 rounded-lg border p-0.5 md:flex" role="radiogroup" aria-label="Preview size">
          {DEVICES.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" role="radio" aria-checked={device === id} aria-label={label} title={label} onClick={() => setDevice(id)} className={cn('rounded-md p-1.5', device === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}><Icon className="size-4" /></button>
          ))}
        </div>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!b.canUndo} onClick={b.undo}><Undo2 /></Button>
          <Button variant="ghost" size="icon" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!b.canRedo} onClick={b.redo}><Redo2 /></Button>
        </div>
        <span role="status" aria-live="polite" className={cn('hidden max-w-64 truncate text-xs sm:block', message?.tone === 'err' ? 'text-destructive' : message ? 'text-success' : 'text-muted-foreground')} title={message?.text}>{message?.text ?? (b.dirty ? 'Unsaved changes' : '')}</span>
        {isPublished && <Button variant="outline" size="sm" className="hidden lg:inline-flex" render={<a href={`/e/${snapshot.slug}`} target="_blank" rel="noopener noreferrer" />} nativeButton={false}>View live <ExternalLink /></Button>}
        <Button size="sm" onClick={() => void onSave()} disabled={!b.dirty || save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
      </header>
      {message?.tone === 'err' && <p role="alert" className="border-b bg-destructive/10 px-3 py-2 text-sm text-destructive sm:hidden">{message.text}</p>}

      {/* On narrow screens the three panels become tabs. */}
      <nav className="flex border-b lg:hidden" role="tablist" aria-label="Builder panels">
        {([['outline', 'Blocks'], ['preview', 'Preview'], ['settings', 'Settings']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={pane === k} onClick={() => setPane(k)} className={cn('flex-1 border-b-2 px-3 py-2 text-sm font-medium', pane === k ? 'border-primary text-primary' : 'border-transparent text-muted-foreground')}>{l}</button>
        ))}
      </nav>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[18rem_minmax(0,1fr)_21rem]">
        <aside className={cn('min-h-0 border-r', pane !== 'outline' && 'hidden lg:block')} aria-label="Blocks">
          <OutlinePanel
            blocks={blocks} selection={selection} presence={preview.data?.presence}
            onSelect={(s) => { select(s, true); setPane('settings'); }}
            onReorder={(next) => setBlocks(() => next)} onToggle={toggle} onDuplicate={duplicate} onRemove={remove} onAdd={add}
          />
        </aside>
        <main className={cn('relative min-h-0', pane !== 'preview' && 'hidden lg:block')} aria-label="Page preview">
          {preview.error && <p role="alert" className="absolute inset-x-3 top-3 z-10 rounded-lg border border-warning/50 bg-warning/15 px-3 py-2 text-sm shadow">This change is not shown yet: {preview.error}</p>}
          {preview.loading && !preview.data && <div className="grid h-full place-items-center text-sm text-muted-foreground">Preparing the preview…</div>}
          <CanvasFrame data={preview.data} selectedId={selectedId} scrollRequest={scrollTo} device={device} onSelect={fromCanvas} />
        </main>
        <aside className={cn('min-h-0 overflow-y-auto border-l', pane !== 'settings' && 'hidden lg:block')} aria-label="Settings">{inspector}</aside>
      </div>
    </div>
  );
}

export { isEventBlock };
