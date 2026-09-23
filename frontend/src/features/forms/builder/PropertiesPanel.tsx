import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { isLayoutType, OPTION_TYPES, type FormDefinition, type FormField } from '../engine/form-definition';
import { ConditionEditor } from './ConditionEditor';
import { keyFromLabel, META_BY_TYPE, slugValue } from './field-meta';

const selectClass =
  'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

function Row({ label, htmlFor, children, hint }: { label: string; htmlFor?: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-xs text-muted-foreground">{label}</Label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

const numOrUndef = (v: string) => (v === '' ? undefined : Number(v));

function OptionsEditor({ field, onChange }: { field: FormField; onChange: (patch: Partial<FormField>) => void }) {
  const options = field.options ?? [];
  const set = (next: typeof options) => onChange({ options: next });
  return (
    <div className="space-y-2">
      {options.map((o, i) => (
        <div key={i} className="flex gap-1.5">
          <Input className="h-8" aria-label={`Option ${i + 1}`} value={o.label}
            onChange={(e) => {
              const label = e.target.value;
              // keep the stored value in step with the label until it's been used elsewhere
              const value = slugValue(label);
              const clash = options.some((x, j) => j !== i && x.value === value);
              set(options.map((x, j) => (j === i ? { label, value: clash ? `${value}_${i + 1}` : value || `option_${i + 1}` } : x)));
            }} />
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove option" disabled={options.length <= 1}
            onClick={() => set(options.filter((_, j) => j !== i))}><Trash2 /></Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => {
        const n = options.length + 1;
        set([...options, { label: `Option ${n}`, value: `option_${n}` }]);
      }}><Plus /> Add option</Button>
    </div>
  );
}

interface Props {
  field: FormField;
  def: FormDefinition;
  onChange: (patch: Partial<FormField>) => void;
}

export function FieldProperties({ field, def, onChange }: Props) {
  const layout = isLayoutType(field.type);
  const meta = META_BY_TYPE[field.type];
  const taken = new Set(def.fields.filter((f) => f.id !== field.id).map((f) => f.key));
  const v = field.validation ?? {};
  const setValidation = (patch: Partial<NonNullable<FormField['validation']>>) => {
    const next = { ...v, ...patch };
    for (const k of Object.keys(next) as (keyof typeof next)[]) if (next[k] === undefined) delete next[k];
    onChange({ validation: Object.keys(next).length ? next : undefined });
  };

  const textual = ['text', 'textarea', 'email', 'phone', 'url', 'password'].includes(field.type);
  const placeholdered = textual || ['number', 'dropdown'].includes(field.type);

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{meta.label}</p>
      </div>

      <Row label={layout ? 'Title' : 'Question'} htmlFor="p-label">
        <Input id="p-label" value={field.label} onChange={(e) => {
          const label = e.target.value;
          // Auto-follow the key while it still matches the label-derived one.
          const followsLabel = field.key === keyFromLabel(field.label, taken);
          onChange({ label, ...(followsLabel && !layout ? { key: keyFromLabel(label, taken) } : {}) });
        }} />
      </Row>

      {(field.type === 'info' || field.type === 'section') && (
        <Row label={field.type === 'info' ? 'Text' : 'Description'}>
          <Textarea rows={4} value={field.content ?? ''} onChange={(e) => onChange({ content: e.target.value || undefined })} />
        </Row>
      )}

      {!layout && (
        <>
          <Row label="Help text" htmlFor="p-help">
            <Input id="p-help" value={field.helpText ?? ''} onChange={(e) => onChange({ helpText: e.target.value || undefined })} />
          </Row>
          {placeholdered && (
            <Row label="Placeholder" htmlFor="p-ph">
              <Input id="p-ph" value={field.placeholder ?? ''} onChange={(e) => onChange({ placeholder: e.target.value || undefined })} />
            </Row>
          )}
          <div className="flex items-center justify-between">
            <Label htmlFor="p-req" className="text-sm">Required</Label>
            <Switch id="p-req" checked={field.required} onCheckedChange={(required) => onChange({ required })} />
          </div>

          {OPTION_TYPES.includes(field.type) && (
            <Row label="Options"><OptionsEditor field={field} onChange={onChange} /></Row>
          )}

          {textual && field.type !== 'email' && field.type !== 'phone' && field.type !== 'url' && (
            <div className="grid grid-cols-2 gap-2">
              <Row label="Min length"><Input type="number" min={0} value={v.minLength ?? ''} onChange={(e) => setValidation({ minLength: numOrUndef(e.target.value) })} /></Row>
              <Row label="Max length"><Input type="number" min={1} value={v.maxLength ?? ''} onChange={(e) => setValidation({ maxLength: numOrUndef(e.target.value) })} /></Row>
            </div>
          )}
          {(field.type === 'number' || field.type === 'multiselect') && (
            <div className="grid grid-cols-2 gap-2">
              <Row label={field.type === 'number' ? 'Min value' : 'Min choices'}><Input type="number" value={v.min ?? ''} onChange={(e) => setValidation({ min: numOrUndef(e.target.value) })} /></Row>
              <Row label={field.type === 'number' ? 'Max value' : 'Max choices'}><Input type="number" value={v.max ?? ''} onChange={(e) => setValidation({ max: numOrUndef(e.target.value) })} /></Row>
            </div>
          )}
          {field.type === 'rating' && (
            <Row label="Stars">
              <select className={selectClass} value={v.max ?? 5} onChange={(e) => setValidation({ max: Number(e.target.value) })}>
                {[3, 4, 5, 7, 10].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </Row>
          )}
          {(textual || field.type === 'number') && (
            <Row label="Default value">
              <Input value={typeof field.defaultValue === 'string' || typeof field.defaultValue === 'number' ? String(field.defaultValue) : ''}
                onChange={(e) => onChange({ defaultValue: e.target.value === '' ? undefined : field.type === 'number' ? Number(e.target.value) : e.target.value })} />
            </Row>
          )}
        </>
      )}

      {def.steps.length > 1 && (
        <Row label="Step">
          <select className={selectClass} value={field.stepId ?? def.steps[0]!.id} onChange={(e) => onChange({ stepId: e.target.value })}>
            {def.steps.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        </Row>
      )}

      <Row label="Visibility" hint="Hidden questions are never asked, required or stored.">
        <ConditionEditor field={field} all={def.fields} onChange={(visibleWhen) => onChange({ visibleWhen })} />
      </Row>

      {!layout && (
        <Row label="Answer key" htmlFor="p-key" hint="Used in exports and conditions. Change with care.">
          <Input id="p-key" className="font-mono text-xs" value={field.key}
            onChange={(e) => onChange({ key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 40) })} />
        </Row>
      )}
    </div>
  );
}
