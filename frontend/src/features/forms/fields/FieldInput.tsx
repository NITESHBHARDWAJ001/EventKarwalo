import { useId, useState } from 'react';
import { FileText, Star, Upload } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { fromLocalInput, toLocalInput } from '@/utils/format';
import type { FormField } from '../engine/form-definition';
import { formatCalculated } from '../engine/form-engine';
import type { UploadFn } from '../upload';
import { SignaturePad } from './SignaturePad';

export interface FieldInputProps {
  field: FormField;
  value: unknown;
  error?: string;
  onChange: (value: unknown) => void;
  disabled?: boolean;
  /** Needed for file/image uploads. */
  upload?: UploadFn;
}

const selectClass =
  'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50';

const str = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));

function FileField({ field, value, onChange, disabled, upload }: FieldInputProps) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const url = typeof value === 'string' ? value : undefined;
  const id = useId();

  const pick = async (file: File | undefined) => {
    if (!file || !upload) return;
    setBusy(true);
    setErr(null);
    try {
      onChange(await upload(file));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      {url && field.type === 'image' && <img src={url} alt="" className="max-h-40 rounded-lg border" />}
      {url && field.type === 'file' && (
        <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm text-primary hover:underline"><FileText className="size-4" />View uploaded file</a>
      )}
      <div>
        <input id={id} type="file" className="sr-only" accept={field.type === 'image' ? 'image/*' : '.pdf,image/*'} disabled={disabled || busy || !upload} onChange={(e) => void pick(e.target.files?.[0])} />
        <Button type="button" variant="outline" size="sm" disabled={disabled || busy || !upload} render={<label htmlFor={id} />} nativeButton={false}>
          <Upload /> {busy ? 'Uploading…' : url ? 'Replace' : 'Choose file'}
        </Button>
        {!upload && <span className="ml-2 text-xs text-muted-foreground">Uploads are unavailable here</span>}
      </div>
      {err && <p className="text-xs text-destructive">{err}</p>}
    </div>
  );
}

/** One question, rendered for its type. Layout blocks (section/info) render as static content. */
export function FieldInput(props: FieldInputProps) {
  const { field, value, error, onChange, disabled } = props;
  const id = useId();

  if (field.type === 'section') {
    return (
      <div className="pt-4">
        <h3 className="font-heading text-lg font-semibold">{field.label}</h3>
        {field.content && <p className="mt-0.5 text-sm text-muted-foreground">{field.content}</p>}
      </div>
    );
  }
  if (field.type === 'info') {
    return <p className="rounded-lg bg-muted px-4 py-3 text-sm whitespace-pre-line text-muted-foreground">{field.content || field.label}</p>;
  }

  const invalid = Boolean(error);
  let control: React.ReactNode;

  switch (field.type) {
    case 'text': case 'email': case 'phone': case 'url': case 'password':
      control = (
        <Input
          id={id} disabled={disabled} aria-invalid={invalid} placeholder={field.placeholder} value={str(value)}
          type={field.type === 'phone' ? 'tel' : field.type === 'password' ? 'password' : field.type}
          autoComplete={field.type === 'password' ? 'new-password' : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      );
      break;
    case 'textarea':
      control = <Textarea id={id} rows={4} disabled={disabled} aria-invalid={invalid} placeholder={field.placeholder} value={str(value)} onChange={(e) => onChange(e.target.value)} />;
      break;
    case 'number':
      control = (
        <Input id={id} type="number" disabled={disabled} aria-invalid={invalid} placeholder={field.placeholder} value={str(value)}
          onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
      );
      break;
    case 'date':
      control = <Input id={id} type="date" disabled={disabled} aria-invalid={invalid} value={str(value)} onChange={(e) => onChange(e.target.value || undefined)} />;
      break;
    case 'time':
      control = <Input id={id} type="time" disabled={disabled} aria-invalid={invalid} value={str(value)} onChange={(e) => onChange(e.target.value || undefined)} />;
      break;
    case 'datetime':
      control = (
        <Input id={id} type="datetime-local" disabled={disabled} aria-invalid={invalid} value={toLocalInput(typeof value === 'string' ? value : null)}
          onChange={(e) => onChange(fromLocalInput(e.target.value) ?? undefined)} />
      );
      break;
    case 'dropdown':
      control = (
        <select id={id} className={selectClass} disabled={disabled} aria-invalid={invalid} value={str(value)} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">{field.placeholder || 'Select…'}</option>
          {field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
      break;
    case 'radio':
      control = (
        <div role="radiogroup" aria-labelledby={`${id}-l`} className="flex flex-wrap gap-2">
          {field.options?.map((o) => (
            <label key={o.value} className={cn('flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors', value === o.value ? 'border-primary bg-primary/5 text-primary' : 'hover:bg-muted', disabled && 'pointer-events-none opacity-50')}>
              <input type="radio" name={id} className="accent-[var(--ek-primary)]" checked={value === o.value} onChange={() => onChange(o.value)} disabled={disabled} />
              {o.label}
            </label>
          ))}
        </div>
      );
      break;
    case 'multiselect': {
      const selected = Array.isArray(value) ? (value as string[]) : [];
      const toggle = (v: string) => { const next = selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]; onChange(next.length ? next : undefined); };
      control = (
        <div role="group" aria-labelledby={`${id}-l`} className="flex flex-wrap gap-2">
          {field.options?.map((o) => (
            <label key={o.value} className={cn('flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors', selected.includes(o.value) ? 'border-primary bg-primary/5 text-primary' : 'hover:bg-muted', disabled && 'pointer-events-none opacity-50')}>
              <input type="checkbox" className="accent-[var(--ek-primary)]" checked={selected.includes(o.value)} onChange={() => toggle(o.value)} disabled={disabled} />
              {o.label}
            </label>
          ))}
        </div>
      );
      break;
    }
    case 'checkbox':
      control = (
        <label className="flex items-start gap-2.5 text-sm">
          <input id={id} type="checkbox" className="mt-0.5 size-4 accent-[var(--ek-primary)]" checked={value === true} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
          <span>{field.label}{field.required && <span className="text-destructive"> *</span>}</span>
        </label>
      );
      break;
    case 'rating': {
      const max = field.validation?.max ?? 5;
      const current = typeof value === 'number' ? value : 0;
      control = (
        <div className="flex gap-1" role="radiogroup" aria-labelledby={`${id}-l`}>
          {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" role="radio" aria-checked={current === n} aria-label={`${n} of ${max}`} disabled={disabled}
              onClick={() => onChange(current === n ? undefined : n)} className="rounded p-0.5 transition-transform hover:scale-110">
              <Star className={cn('size-7', n <= current ? 'fill-ek-accent text-ek-accent' : 'text-border')} />
            </button>
          ))}
        </div>
      );
      break;
    }
    case 'address': {
      const a = (value && typeof value === 'object' ? value : {}) as Record<string, string>;
      const set = (k: string, v: string) => onChange({ ...a, [k]: v });
      control = (
        <div className="grid gap-2 sm:grid-cols-2">
          <Input className="sm:col-span-2" aria-label="Address line 1" placeholder="Street address" disabled={disabled} value={a.line1 ?? ''} onChange={(e) => set('line1', e.target.value)} />
          <Input className="sm:col-span-2" aria-label="Address line 2" placeholder="Apartment, suite (optional)" disabled={disabled} value={a.line2 ?? ''} onChange={(e) => set('line2', e.target.value)} />
          <Input aria-label="City" placeholder="City" disabled={disabled} value={a.city ?? ''} onChange={(e) => set('city', e.target.value)} />
          <Input aria-label="State" placeholder="State" disabled={disabled} value={a.state ?? ''} onChange={(e) => set('state', e.target.value)} />
          <Input aria-label="Postal code" placeholder="Postal code" disabled={disabled} value={a.postalCode ?? ''} onChange={(e) => set('postalCode', e.target.value)} />
          <Input aria-label="Country" placeholder="Country" disabled={disabled} value={a.country ?? ''} onChange={(e) => set('country', e.target.value)} />
        </div>
      );
      break;
    }
    case 'calculated':
      control = (
        <output id={id} aria-live="polite" className="flex h-11 items-center rounded-lg border bg-muted/50 px-3 font-heading text-xl font-semibold tabular-nums">
          {formatCalculated(field, value)}
        </output>
      );
      break;
    case 'signature':
      control = <SignaturePad value={typeof value === 'string' ? value : undefined} onChange={onChange} disabled={disabled} />;
      break;
    case 'file': case 'image':
      control = <FileField {...props} />;
      break;
    default:
      control = null;
  }

  return (
    <div className="space-y-1.5">
      {field.type !== 'checkbox' && (
        <Label id={`${id}-l`} htmlFor={id}>{field.label}{field.required && <span className="text-destructive"> *</span>}</Label>
      )}
      {control}
      {field.helpText && !error && <p className="text-xs text-muted-foreground">{field.helpText}</p>}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
