import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Bold, Heading2, ImagePlus, Italic, Link2, List, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { staffUploader } from '@/features/forms/upload';
import { parseVideoUrl } from '@/features/public-event/blocks/block-meta';
import { fromLocalInput, toLocalInput } from '@/utils/format';
import type { BlockConfig } from '../../public-page.api';
import { Field } from '../ui';
import type { InspectorCtx } from './context';

type Props = { block: BlockConfig; ctx: InspectorCtx };
const dataOf = <T,>(b: BlockConfig): T => (b.data ?? {}) as T;
const baseData = (b: BlockConfig) => (b.data ?? {}) as Record<string, unknown>;

// ------------------------------------------------------------------ text

export function RichTextEditor({ block, ctx }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const body = dataOf<{ body?: string }>(block).body ?? '';
  const set = (v: string) => ctx.setBlock(block.id, { data: { ...baseData(block), body: v } }, `text-${block.id}`);

  /** Wraps the selection (or inserts a placeholder), or prefixes each selected line. */
  const apply = (kind: 'bold' | 'italic' | 'link' | 'heading' | 'list') => {
    const ta = ref.current; if (!ta) return;
    const { selectionStart: a, selectionEnd: b } = ta;
    const sel = body.slice(a, b);
    let next: string; let caret: [number, number];
    if (kind === 'bold' || kind === 'italic') {
      const m = kind === 'bold' ? '**' : '*'; const t = sel || (kind === 'bold' ? 'bold text' : 'italic text');
      next = body.slice(0, a) + m + t + m + body.slice(b); caret = [a + m.length, a + m.length + t.length];
    } else if (kind === 'link') {
      const t = sel || 'link text';
      next = body.slice(0, a) + `[${t}](https://)` + body.slice(b); caret = [a + t.length + 4, a + t.length + 12];
    } else {
      const prefix = kind === 'heading' ? '## ' : '- ';
      const start = body.lastIndexOf('\n', a - 1) + 1;
      const chunk = body.slice(start, b || a).split('\n').map((l) => prefix + l).join('\n');
      next = body.slice(0, start) + chunk + body.slice(b || a); caret = [start, start + chunk.length];
    }
    set(next);
    requestAnimationFrame(() => { ta.focus(); ta.setSelectionRange(caret[0], caret[1]); });
  };
  const tools = [['bold', Bold, 'Bold'], ['italic', Italic, 'Italic'], ['heading', Heading2, 'Heading'], ['list', List, 'Bullet list'], ['link', Link2, 'Link']] as const;
  return (
    <div className="space-y-2">
      <div className="flex gap-1" role="toolbar" aria-label="Text formatting">
        {tools.map(([k, Icon, name]) => <Button key={k} type="button" size="icon-sm" variant="outline" aria-label={name} title={name} onClick={() => apply(k)}><Icon /></Button>)}
      </div>
      <Textarea ref={ref} aria-label="Text" rows={12} maxLength={6000} value={body} onChange={(e) => set(e.target.value)} placeholder={'## A heading\n\nA paragraph with **bold**, *italic* and a [link](https://example.com).\n\n- A bullet\n- Another bullet'} />
      <p className="text-xs text-muted-foreground">Leave a blank line between paragraphs. Links must start with https://. {body.length}/6000</p>
    </div>
  );
}

// ------------------------------------------------------------------ photos

type Img = { url: string; alt?: string; caption?: string };

export function GalleryEditor({ block, ctx }: Props) {
  const images = dataOf<{ images?: Img[] }>(block).images ?? [];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (next: Img[], coalesce?: string) => ctx.setBlock(block.id, { data: { ...baseData(block), images: next } }, coalesce);
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true); setError(null);
    try {
      const up = staffUploader(ctx.orgId, ctx.eventId);
      const added: Img[] = [];
      for (const f of Array.from(files).slice(0, 12 - images.length)) added.push({ url: await up(f) });
      set([...images, ...added]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Upload failed'); } finally { setBusy(false); }
  };
  const move = (i: number, by: -1 | 1) => { const j = i + by; if (j < 0 || j >= images.length) return; const n = [...images]; [n[i], n[j]] = [n[j]!, n[i]!]; set(n); };
  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {images.map((im, i) => (
          <li key={im.url + i} className="space-y-2 rounded-lg border p-2">
            <div className="flex gap-2">
              <img src={im.url} alt="" className="size-16 shrink-0 rounded-md object-cover" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Input aria-label={`Photo ${i + 1} description for screen readers`} placeholder="Describe the photo" maxLength={120} value={im.alt ?? ''} onChange={(e) => set(images.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)), `alt-${block.id}-${i}`)} />
                <Input aria-label={`Photo ${i + 1} caption`} placeholder="Caption (optional)" maxLength={160} value={im.caption ?? ''} onChange={(e) => set(images.map((x, j) => (j === i ? { ...x, caption: e.target.value } : x)), `cap-${block.id}-${i}`)} />
              </div>
            </div>
            <div className="flex justify-end gap-1">
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move photo ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move photo ${i + 1} down`} disabled={i === images.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove photo ${i + 1}`} onClick={() => set(images.filter((_, j) => j !== i))}><Trash2 /></Button>
            </div>
          </li>
        ))}
      </ul>
      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-3 text-sm font-medium hover:bg-muted/60 aria-disabled:opacity-50" aria-disabled={busy || images.length >= 12}>
        <ImagePlus className="size-4" />{busy ? 'Uploading…' : images.length >= 12 ? 'Maximum 12 photos' : 'Add photos'}
        <input type="file" accept="image/*" multiple className="sr-only" disabled={busy || images.length >= 12} onChange={(e) => { void upload(e.target.files); e.target.value = ''; }} />
      </label>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">Up to 12 photos, 5 MB each. Add a short description so everyone can follow along.</p>
    </div>
  );
}

// ------------------------------------------------------------------ video

export function VideoEditor({ block, ctx }: Props) {
  const d = dataOf<{ url?: string; caption?: string }>(block);
  const parsed = d.url ? parseVideoUrl(d.url) : null;
  const set = (patch: object, key: string) => ctx.setBlock(block.id, { data: { ...d, ...patch } }, `${key}-${block.id}`);
  return (
    <div className="space-y-3">
      <Field label="Video link" htmlFor={`v-${block.id}`} hint="A YouTube or Vimeo address, for example https://www.youtube.com/watch?v=…">
        <Input id={`v-${block.id}`} type="url" inputMode="url" placeholder="https://" value={d.url ?? ''} aria-invalid={Boolean(d.url) && !parsed} onChange={(e) => set({ url: e.target.value }, 'url')} />
      </Field>
      {d.url && (parsed ? <p role="status" className="text-xs text-success">Found a {parsed.provider === 'youtube' ? 'YouTube' : 'Vimeo'} video.</p> : <p role="alert" className="text-xs text-destructive">That is not a YouTube or Vimeo link. Only those two are allowed.</p>)}
      <Field label="Caption" htmlFor={`vc-${block.id}`}><Input id={`vc-${block.id}`} maxLength={200} value={d.caption ?? ''} onChange={(e) => set({ caption: e.target.value }, 'caption')} /></Field>
    </div>
  );
}

// ------------------------------------------------------------------ countdown

export function CountdownEditor({ block, ctx }: Props) {
  const d = dataOf<{ target?: string; doneText?: string }>(block);
  const custom = Boolean(d.target && d.target !== 'event');
  const set = (patch: object, key: string) => ctx.setBlock(block.id, { data: { ...d, ...patch } }, `${key}-${block.id}`);
  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="Count down to" className="space-y-1.5">
        {([[false, 'The event start', ctx.eventStartsAt ? new Date(ctx.eventStartsAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Set a start date in event settings first'], [true, 'A different date', 'For example when registration closes']] as const).map(([isCustom, label, hint]) => (
          <button key={label} type="button" role="radio" aria-checked={custom === isCustom} onClick={() => set({ target: isCustom ? d.target && d.target !== 'event' ? d.target : new Date(Date.now() + 7 * 86_400_000).toISOString() : 'event' }, 'target')}
            className={`flex w-full flex-col rounded-lg border px-3 py-2 text-left ${custom === isCustom ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:border-primary/50'}`}>
            <span className="text-sm font-medium">{label}</span><span className="text-xs text-muted-foreground">{hint}</span>
          </button>
        ))}
      </div>
      {custom && <Field label="Date and time" htmlFor={`cd-${block.id}`}><Input id={`cd-${block.id}`} type="datetime-local" value={toLocalInput(d.target ?? null)} onChange={(e) => { const iso = fromLocalInput(e.target.value); if (iso) set({ target: iso }, 'target'); }} /></Field>}
      <Field label="Message when it is over" htmlFor={`cdm-${block.id}`}><Input id={`cdm-${block.id}`} maxLength={80} placeholder="It has started!" value={d.doneText ?? ''} onChange={(e) => set({ doneText: e.target.value }, 'done')} /></Field>
    </div>
  );
}

// ------------------------------------------------------------------ key numbers

export function StatsEditor({ block, ctx }: Props) {
  const items = dataOf<{ items?: { value: string; label: string }[] }>(block).items ?? [];
  const set = (next: { value: string; label: string }[], key?: string) => ctx.setBlock(block.id, { data: { ...baseData(block), items: next } }, key);
  return (
    <div className="space-y-2">
      {items.map((s, i) => (
        <div key={i} className="grid grid-cols-[5.5rem_1fr_auto] gap-2">
          <Input aria-label={`Number ${i + 1}`} placeholder="1,200+" maxLength={16} value={s.value} onChange={(e) => set(items.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)), `sv-${block.id}-${i}`)} />
          <Input aria-label={`Label ${i + 1}`} placeholder="Attendees" maxLength={40} value={s.label} onChange={(e) => set(items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)), `sl-${block.id}-${i}`)} />
          <Button type="button" size="icon" variant="ghost" aria-label={`Remove number ${i + 1}`} onClick={() => set(items.filter((_, j) => j !== i))}><Trash2 /></Button>
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" disabled={items.length >= 8} onClick={() => set([...items, { value: '', label: '' }])}><Plus /> Add a number</Button>
      <p className="text-xs text-muted-foreground">Up to 8. Rows missing the number or the label are skipped. Only add figures that are true.</p>
    </div>
  );
}
