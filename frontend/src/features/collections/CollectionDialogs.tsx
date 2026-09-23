import { useMemo, useState } from 'react';
import { Plus, Trash2, Upload } from 'lucide-react';
import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { AnswerValue } from '@/features/forms/answers';
import { INPUT_FIELD_TYPES, OPTION_TYPES, type FieldType, type FormDefinition, type FormField } from '@/features/forms/engine/form-definition';
import { FormRenderer } from '@/features/forms/FormRenderer';
import { staffUploader } from '@/features/forms/upload';
import { PassPanel } from '@/features/qr/PassPanel';
import { keyFromLabel, META_BY_TYPE, slugValue, uid } from '@/features/forms/builder/field-meta';
import { parseCsv } from '@/utils/csv';
import { useImport, useSaveRecord, useUpdateCollection, type DataRecord, type ImportResult } from './collections.api';

const asDefinition = (fields: FormField[]): FormDefinition => ({ steps: [{ id: 's', title: '' }], fields: fields.map((f) => ({ ...f, stepId: 's' })) });

interface Ctx { orgId: string; eventId: string; collectionId: string; fields: FormField[] }

// ---------------------------------------------------------------- record
export function RecordDialog({ ctx, record, open, onOpenChange, canEdit, onDelete }: {
  ctx: Ctx; record: DataRecord | 'new' | null; open: boolean; onOpenChange: (o: boolean) => void; canEdit: boolean; onDelete?: () => void;
}) {
  const save = useSaveRecord(ctx.orgId, ctx.eventId, ctx.collectionId);
  const [serverErrors, setServerErrors] = useState<Record<string, string> | undefined>();
  const [message, setMessage] = useState<string | null>(null);
  const def = useMemo(() => asDefinition(ctx.fields), [ctx.fields]);
  const existing = record && record !== 'new' ? record : null;

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setServerErrors(undefined); setMessage(null); save.reset(); } }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{existing ? (canEdit ? 'Edit record' : 'Record') : 'Add record'}</DialogTitle>
          <DialogDescription>{existing ? 'Changes are saved to this collection.' : 'Fill in what you know — only required fields must be completed.'}</DialogDescription>
        </DialogHeader>

        {existing && !canEdit ? (
          <dl className="space-y-4">
            {ctx.fields.map((f) => (
              <div key={f.id}><dt className="text-xs font-medium text-muted-foreground">{f.label}</dt><dd className="mt-0.5 text-sm"><AnswerValue field={f} value={existing.data[f.key]} /></dd></div>
            ))}
          </dl>
        ) : (
          <>
            {message && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{message}</p>}
            <FormRenderer
              key={existing?.id ?? 'new'} definition={def} initial={existing?.data} submitting={save.isPending} serverErrors={serverErrors}
              submitLabel={existing ? 'Save changes' : 'Add record'} upload={staffUploader(ctx.orgId, ctx.eventId)}
              onSubmit={(data) => {
                setMessage(null);
                save.mutate({ id: existing?.id, data }, {
                  onSuccess: () => onOpenChange(false),
                  onError: (e) => {
                    if (e instanceof ApiError && e.code === 'SUBMISSION_INVALID') setServerErrors(e.details as Record<string, string>);
                    setMessage(e instanceof ApiError ? e.message : 'Could not save the record.');
                  },
                });
              }}
            />
          </>
        )}
        {existing && <PassPanel eventId={ctx.eventId} subjectType="RECORD" subjectId={existing.id} eligible />}
        {existing && onDelete && <Button variant="ghost" className="justify-self-start text-destructive" onClick={onDelete}><Trash2 /> Delete record</Button>}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- import
const norm = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');

function convert(field: FormField, raw: string): unknown {
  const v = raw.trim();
  if (v === '') return undefined;
  switch (field.type) {
    case 'number': case 'rating': return Number(v);
    case 'checkbox': return /^(true|yes|y|1|checked)$/i.test(v);
    case 'dropdown': case 'radio': return field.options?.find((o) => norm(o.label) === norm(v) || o.value === v)?.value ?? v;
    case 'multiselect':
      return v.split(/[;,]/).map((x) => x.trim()).filter(Boolean).map((x) => field.options?.find((o) => norm(o.label) === norm(x) || o.value === x)?.value ?? x);
    default: return v;
  }
}

export function ImportDialog({ ctx, open, onOpenChange }: { ctx: Ctx; open: boolean; onOpenChange: (o: boolean) => void }) {
  const imp = useImport(ctx.orgId, ctx.eventId, ctx.collectionId);
  const [parsed, setParsed] = useState<{ file: string; headers: string[]; rows: string[][] } | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mapping = useMemo(() => {
    if (!parsed) return [];
    return parsed.headers.map((h) => ctx.fields.find((f) => norm(f.label) === norm(h) || f.key === norm(h) || norm(f.key) === norm(h)) ?? null);
  }, [parsed, ctx.fields]);
  const matched = mapping.filter(Boolean).length;

  const reset = () => { setParsed(null); setResult(null); setError(null); imp.reset(); };

  const onFile = async (file?: File) => {
    if (!file) return;
    setError(null);
    setResult(null);
    if (file.size > 2 * 1024 * 1024) return setError('Choose a CSV under 2 MB.');
    const rows = parseCsv(await file.text());
    if (rows.length < 2) return setError('That file has no data rows.');
    if (rows.length - 1 > 2000) return setError('Import at most 2,000 rows at a time.');
    setParsed({ file: file.name, headers: rows[0]!, rows: rows.slice(1) });
  };

  const run = () => {
    if (!parsed) return;
    const data = parsed.rows.map((row) => {
      const rec: Record<string, unknown> = {};
      mapping.forEach((f, i) => { if (f) { const v = convert(f, row[i] ?? ''); if (v !== undefined) rec[f.key] = v; } });
      return rec;
    });
    imp.mutate(data, { onSuccess: setResult, onError: (e) => setError(e instanceof ApiError ? e.message : 'Import failed.') });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import from CSV</DialogTitle>
          <DialogDescription>The first row must be column headings. They're matched to your fields by name.</DialogDescription>
        </DialogHeader>

        {!result && (
          <>
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-6 text-center text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:bg-muted/50">
              <Upload className="size-5" />
              {parsed ? parsed.file : 'Choose a .csv file'}
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
            </label>

            {parsed && (
              <div className="space-y-3 text-sm">
                <p><span className="font-medium">{parsed.rows.length}</span> rows · <span className="font-medium">{matched}</span> of {parsed.headers.length} columns matched</p>
                <ul className="space-y-1">
                  {parsed.headers.map((h, i) => (
                    <li key={i} className="flex items-center justify-between gap-3 rounded-md bg-muted/60 px-3 py-1.5">
                      <span className="truncate">{h}</span>
                      <span className={mapping[i] ? 'text-success' : 'text-muted-foreground'}>{mapping[i] ? `→ ${mapping[i]!.label}` : 'ignored'}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

        {result && (
          <div className="space-y-3 text-sm" role="status">
            <p className="text-base font-medium">{result.created} imported{result.failed.length ? `, ${result.failed.length} skipped` : ''}</p>
            {result.failed.length > 0 && (
              <ul className="space-y-1 text-muted-foreground">
                {result.failed.slice(0, 6).map((f) => (
                  <li key={f.row}>Row {f.row + 1}: {Object.entries(f.errors).map(([k, m]) => `${ctx.fields.find((x) => x.key === k)?.label ?? k} — ${m}`).join('; ')}</li>
                ))}
                {result.failed.length > 6 && <li>…and {result.failed.length - 6} more</li>}
              </ul>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{result ? 'Done' : 'Cancel'}</Button>
          {!result && <Button disabled={!parsed || matched === 0 || imp.isPending} onClick={run}>{imp.isPending ? 'Importing…' : 'Import'}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- fields editor
const selectClass = 'h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';
const EDITABLE_TYPES = INPUT_FIELD_TYPES.filter((t) => t !== 'password' && t !== 'signature');

export function FieldsDialog({ ctx, open, onOpenChange }: { ctx: Ctx; open: boolean; onOpenChange: (o: boolean) => void }) {
  const update = useUpdateCollection(ctx.orgId, ctx.eventId, ctx.collectionId);
  const [fields, setFields] = useState<FormField[]>(ctx.fields);
  const [error, setError] = useState<string | null>(null);

  const patch = (id: string, p: Partial<FormField>) => setFields((prev) => prev.map((f) => (f.id === id ? { ...f, ...p } : f)));

  const add = () => {
    const label = `Field ${fields.length + 1}`;
    setFields((prev) => [...prev, { id: uid(), key: keyFromLabel(label, new Set(prev.map((f) => f.key))), label, type: 'text', required: false }]);
  };

  const save = () => {
    setError(null);
    const cleaned = fields.map((f) => ({ ...f, label: f.label.trim() }));
    if (cleaned.some((f) => !f.label)) return setError('Every field needs a name.');
    update.mutate({ fields: cleaned }, {
      onSuccess: () => onOpenChange(false),
      onError: (e) => setError(e instanceof ApiError ? e.message : 'Could not save fields.'),
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (o) { setFields(ctx.fields); setError(null); } }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit fields</DialogTitle>
          <DialogDescription>Columns in this collection. Removing a field hides its data; existing values stay stored.</DialogDescription>
        </DialogHeader>

        <ul className="space-y-3">
          {fields.map((f) => (
            <li key={f.id} className="space-y-2 rounded-xl border p-3">
              <div className="grid gap-2 sm:grid-cols-[1fr_11rem_auto]">
                <Input aria-label="Field name" value={f.label} onChange={(e) => patch(f.id, { label: e.target.value })} />
                <select aria-label="Field type" className={selectClass} value={f.type} onChange={(e) => {
                  const type = e.target.value as FieldType;
                  patch(f.id, { type, options: OPTION_TYPES.includes(type) ? f.options?.length ? f.options : [{ label: 'Option 1', value: 'option_1' }] : undefined });
                }}>
                  {EDITABLE_TYPES.map((t) => <option key={t} value={t}>{META_BY_TYPE[t].label}</option>)}
                </select>
                <div className="flex items-center gap-3">
                  <Label className="flex items-center gap-2 text-xs text-muted-foreground"><Switch checked={f.required} onCheckedChange={(required) => patch(f.id, { required })} />Required</Label>
                  <Button variant="ghost" size="icon-sm" aria-label={`Remove ${f.label}`} disabled={fields.length <= 1} onClick={() => setFields((prev) => prev.filter((x) => x.id !== f.id))}><Trash2 /></Button>
                </div>
              </div>
              {OPTION_TYPES.includes(f.type) && (
                <div>
                  <Label className="text-xs text-muted-foreground" htmlFor={`o-${f.id}`}>Options (comma-separated)</Label>
                  <Input id={`o-${f.id}`} defaultValue={f.options?.map((o) => o.label).join(', ')}
                    onBlur={(e) => {
                      const labels = [...new Set(e.target.value.split(',').map((x) => x.trim()).filter(Boolean))];
                      // keep existing stored values for options whose label didn't change
                      patch(f.id, { options: labels.map((label) => ({ label, value: f.options?.find((o) => o.label === label)?.value ?? slugValue(label) })) });
                    }} />
                </div>
              )}
            </li>
          ))}
        </ul>
        <Button variant="outline" size="sm" className="justify-self-start" onClick={add}><Plus /> Add field</Button>

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={update.isPending}>{update.isPending ? 'Saving…' : 'Save fields'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
