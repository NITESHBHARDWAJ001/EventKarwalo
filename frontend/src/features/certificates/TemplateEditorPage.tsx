import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Plus, Trash2 } from 'lucide-react';
import { ApiError } from '@/api/client';
import { ErrorState, FullScreenLoader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ImageField } from '@/components/ImageField';
import { staffUploader } from '@/features/forms/upload';
import { useOrg } from '@/hooks/useOrg';
import { cn } from '@/lib/utils';
import { canvasToBlob, REFERENCE_WIDTH, renderCertificate, resolveFieldText } from './certificate-render';
import { PLACEHOLDER_KEYS, useSaveTemplate, useTemplate, type CertificateField, type PlaceholderKey } from './certificates.api';

const selectClass = 'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';
const PLACEHOLDER_LABEL: Record<PlaceholderKey, string> = { name: "Recipient's name", eventName: 'Event name', date: 'Date', orgName: 'Organization name' };
const FONT_LABEL: Record<CertificateField['fontFamily'], string> = { fraunces: 'Fraunces', inter: 'Inter', sora: 'Sora', 'plex-serif': 'IBM Plex Serif', 'dm-sans': 'DM Sans' };

function newField(): CertificateField {
  return { id: crypto.randomUUID(), kind: 'placeholder', placeholder: 'name', x: 50, y: 50, fontSize: 40, fontFamily: 'inter', color: '#1F2A44', align: 'center', bold: false };
}

export function TemplateEditorPage() {
  const { eventId = '', templateId = '' } = useParams();
  const { org } = useOrg();
  const { data: template, isPending, isError, error, refetch } = useTemplate(org.id, eventId, templateId);
  const save = useSaveTemplate(org.id, eventId, templateId);

  const [name, setName] = useState('');
  const [backgroundUrl, setBackgroundUrl] = useState('');
  const [fields, setFields] = useState<CertificateField[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error2, setError2] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);

  useEffect(() => {
    if (!template) return;
    setName(template.name);
    setBackgroundUrl(template.backgroundUrl);
    setFields(template.fields);
    setSelected(template.fields[0]?.id ?? null);
    setDirty(false);
  }, [template]);

  const containerRef = useRef<HTMLDivElement>(null);
  const [previewWidth, setPreviewWidth] = useState(REFERENCE_WIDTH);
  const dragId = useRef<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => entry && setPreviewWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [backgroundUrl]);

  const patchField = (id: string, patch: Partial<CertificateField>) => {
    setFields((fs) => fs.map((f) => (f.id === id ? ({ ...f, ...patch } as CertificateField) : f)));
    setDirty(true);
  };

  const onPointerDown = (id: string) => (e: React.PointerEvent) => {
    e.preventDefault();
    dragId.current = id;
    setSelected(id);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const id = dragId.current;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!id || !rect) return;
    const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
    patchField(id, { x, y });
  };
  const onPointerUp = () => { dragId.current = null; };

  const addField = () => {
    const f = newField();
    setFields((fs) => [...fs, f]);
    setSelected(f.id);
    setDirty(true);
  };
  const removeField = (id: string) => {
    setFields((fs) => fs.filter((f) => f.id !== id));
    setSelected((s) => (s === id ? null : s));
    setDirty(true);
  };

  const submit = () => {
    if (name.trim().length < 2) return setError2('Give the template a name.');
    if (fields.length === 0) return setError2('Add at least one field.');
    save.mutate(
      { name: name.trim(), backgroundUrl, fields },
      { onSuccess: () => { setDirty(false); setError2(null); }, onError: (err) => setError2(err instanceof ApiError ? err.message : 'Could not save the template.') },
    );
  };

  const downloadPreview = async () => {
    setPreviewing(true);
    try {
      const canvas = await renderCertificate(backgroundUrl, fields, null);
      const blob = await canvasToBlob(canvas);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `${name || 'certificate'}-preview.png`; a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError2(e instanceof Error ? e.message : 'Could not render a preview.');
    } finally {
      setPreviewing(false);
    }
  };

  if (isPending) return <FullScreenLoader />;
  if (isError) return <ErrorState message={error.message} onRetry={() => void refetch()} />;

  const scale = previewWidth / REFERENCE_WIDTH;
  const activeField = fields.find((f) => f.id === selected) ?? null;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <Link to="../.." relative="path" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Certificates</Link>
        <div className="flex items-center gap-2">
          {dirty && <span className="text-xs text-muted-foreground">Unsaved changes</span>}
          <Button variant="outline" size="sm" disabled={previewing} onClick={() => void downloadPreview()}><Download /> {previewing ? 'Rendering…' : 'Download preview'}</Button>
          <Button size="sm" disabled={!dirty || save.isPending} onClick={submit}>{save.isPending ? 'Saving…' : 'Save'}</Button>
        </div>
      </div>

      <div className="space-y-1.5 sm:max-w-sm">
        <Label htmlFor="tpl-name">Template name</Label>
        <Input id="tpl-name" value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div>
          <div
            ref={containerRef}
            className="relative w-full select-none overflow-hidden rounded-xl border bg-muted shadow-sm"
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
          >
            <img src={backgroundUrl} alt="" className="block w-full" draggable={false} onLoad={() => containerRef.current && setPreviewWidth(containerRef.current.getBoundingClientRect().width)} />
            {fields.map((f) => (
              <div
                key={f.id}
                role="button"
                tabIndex={0}
                aria-label={`Field: ${f.kind === 'text' ? f.text : PLACEHOLDER_LABEL[f.placeholder]}`}
                onPointerDown={onPointerDown(f.id)}
                onClick={() => setSelected(f.id)}
                className={cn(
                  'absolute -translate-x-1/2 -translate-y-1/2 cursor-move whitespace-nowrap rounded px-1 outline-2 outline-offset-4 outline-dashed',
                  f.id === selected ? 'outline-[var(--ek-primary)]' : 'outline-transparent hover:outline-[var(--ek-border)]',
                )}
                style={{
                  left: `${f.x}%`, top: `${f.y}%`,
                  fontSize: `${f.fontSize * scale}px`,
                  fontWeight: f.bold ? 700 : 500,
                  color: f.color,
                  textAlign: f.align,
                }}
              >
                {resolveFieldText(f, null)}
              </div>
            ))}
          </div>
          <div className="mt-4">
            <ImageField label="Background" aspect="wide" value={backgroundUrl} onChange={(u) => { if (u) { setBackgroundUrl(u); setDirty(true); } }} upload={staffUploader(org.id, eventId)} />
          </div>
        </div>

        <aside className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Fields</h3>
            <Button variant="outline" size="sm" onClick={addField}><Plus /> Add</Button>
          </div>

          <ul className="space-y-1">
            {fields.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  onClick={() => setSelected(f.id)}
                  className={cn('flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm', f.id === selected ? 'border-primary bg-primary/5' : 'hover:bg-muted')}
                >
                  <span className="truncate">{f.kind === 'text' ? f.text : PLACEHOLDER_LABEL[f.placeholder]}</span>
                </button>
              </li>
            ))}
          </ul>

          {activeField && (
            <div className="space-y-3 rounded-xl border bg-card p-4 shadow-sm">
              <div className="space-y-1.5">
                <Label>Content</Label>
                <select className={selectClass} value={activeField.kind} onChange={(e) => patchField(activeField.id, e.target.value === 'text' ? { kind: 'text', text: 'Text' } : { kind: 'placeholder', placeholder: 'name' })}>
                  <option value="placeholder">Filled in automatically</option>
                  <option value="text">Fixed text</option>
                </select>
              </div>
              {activeField.kind === 'placeholder' ? (
                <div className="space-y-1.5">
                  <Label>Value</Label>
                  <select className={selectClass} value={activeField.placeholder} onChange={(e) => patchField(activeField.id, { placeholder: e.target.value as PlaceholderKey })}>
                    {PLACEHOLDER_KEYS.map((k) => <option key={k} value={k}>{PLACEHOLDER_LABEL[k]}</option>)}
                  </select>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label>Text</Label>
                  <Input value={activeField.text} onChange={(e) => patchField(activeField.id, { text: e.target.value })} />
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Font</Label>
                  <select className={selectClass} value={activeField.fontFamily} onChange={(e) => patchField(activeField.id, { fontFamily: e.target.value as CertificateField['fontFamily'] })}>
                    {(Object.keys(FONT_LABEL) as CertificateField['fontFamily'][]).map((k) => <option key={k} value={k}>{FONT_LABEL[k]}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Size</Label>
                  <Input type="number" min={8} max={200} value={activeField.fontSize} onChange={(e) => patchField(activeField.id, { fontSize: Number(e.target.value) || activeField.fontSize })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Align</Label>
                  <select className={selectClass} value={activeField.align} onChange={(e) => patchField(activeField.id, { align: e.target.value as CertificateField['align'] })}>
                    <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Color</Label>
                  <input type="color" className="h-9 w-full rounded-lg border border-input" value={activeField.color} onChange={(e) => patchField(activeField.id, { color: e.target.value })} />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="accent-[var(--ek-primary)]" checked={activeField.bold} onChange={(e) => patchField(activeField.id, { bold: e.target.checked })} />
                Bold
              </label>
              <Button variant="ghost" size="sm" className="text-destructive" onClick={() => removeField(activeField.id)}><Trash2 /> Remove field</Button>
            </div>
          )}
        </aside>
      </div>
      {error2 && <p role="alert" className="text-sm text-destructive">{error2}</p>}
    </div>
  );
}
