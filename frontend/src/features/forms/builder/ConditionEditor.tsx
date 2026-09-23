import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Condition, FieldType, FormField, Rule } from '../engine/form-definition';
import { isLayoutType } from '../engine/form-definition';

const selectClass =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

type Op = Rule['op'];
const OP_LABEL: Record<Op, string> = {
  eq: 'is', neq: 'is not', in: 'is any of', notIn: 'is none of', contains: 'contains',
  gt: 'is greater than', gte: 'is at least', lt: 'is less than', lte: 'is at most', filled: 'is answered', empty: 'is not answered',
};

/** Which operators make sense for a source question. */
function opsFor(type: FieldType): Op[] {
  switch (type) {
    case 'dropdown': case 'radio': return ['eq', 'neq', 'in', 'notIn', 'filled', 'empty'];
    case 'multiselect': return ['contains', 'in', 'filled', 'empty'];
    case 'number': case 'rating': return ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'filled', 'empty'];
    case 'checkbox': return ['eq'];
    case 'text': case 'textarea': case 'email': case 'phone': case 'url': return ['eq', 'neq', 'contains', 'filled', 'empty'];
    default: return ['filled', 'empty'];
  }
}

const NO_VALUE: Op[] = ['filled', 'empty'];

function ValueInput({ source, rule, onChange }: { source: FormField; rule: Rule; onChange: (v: Rule['value']) => void }) {
  if (NO_VALUE.includes(rule.op)) return null;

  if (source.type === 'checkbox') {
    return (
      <select className={selectClass} value={String(rule.value ?? true)} onChange={(e) => onChange(e.target.value === 'true')}>
        <option value="true">checked</option><option value="false">unchecked</option>
      </select>
    );
  }
  if (source.options?.length) {
    if (rule.op === 'in' || rule.op === 'notIn') {
      const sel = Array.isArray(rule.value) ? rule.value : [];
      return (
        <div className="flex flex-wrap gap-1.5">
          {source.options.map((o) => {
            const on = sel.includes(o.value);
            return (
              <button key={o.value} type="button" aria-pressed={on}
                onClick={() => onChange(on ? sel.filter((x) => x !== o.value) : [...sel, o.value])}
                className={`rounded-md border px-2 py-0.5 text-xs ${on ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-muted'}`}>
                {o.label}
              </button>
            );
          })}
        </div>
      );
    }
    return (
      <select className={selectClass} value={String(rule.value ?? '')} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose…</option>
        {source.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  }
  const numeric = source.type === 'number' || source.type === 'rating';
  return (
    <Input className="h-8" type={numeric ? 'number' : 'text'} value={String(rule.value ?? '')} placeholder="Value"
      onChange={(e) => onChange(numeric ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)} />
  );
}

/** "Show this question only when …" — edits a generic rule group, no per-form hardcoding. */
export function ConditionEditor({ field, all, onChange }: { field: FormField; all: FormField[]; onChange: (c: Condition | undefined) => void }) {
  const sources = all.filter((f) => f.id !== field.id && !isLayoutType(f.type));
  const cond = field.visibleWhen;

  if (!cond) {
    return (
      <Button type="button" variant="outline" size="sm" disabled={sources.length === 0} onClick={() => {
        const first = sources[0];
        if (first) onChange({ combinator: 'all', rules: [{ field: first.key, op: opsFor(first.type)[0]!, value: first.options?.[0]?.value }] });
      }}>
        <Plus /> Add a condition
      </Button>
    );
  }

  const setRule = (i: number, patch: Partial<Rule>) => onChange({ ...cond, rules: cond.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm">
        Show when
        <select className={`${selectClass} w-auto`} value={cond.combinator} aria-label="Match all or any" onChange={(e) => onChange({ ...cond, combinator: e.target.value as 'all' | 'any' })}>
          <option value="all">all</option><option value="any">any</option>
        </select>
        of these match:
      </div>

      {cond.rules.map((rule, i) => {
        const source = all.find((f) => f.key === rule.field);
        return (
          <div key={i} className="space-y-1.5 rounded-lg border bg-muted/40 p-2">
            <div className="flex gap-1.5">
              <select className={selectClass} aria-label="Question" value={rule.field} onChange={(e) => {
                const s = all.find((f) => f.key === e.target.value)!;
                setRule(i, { field: s.key, op: opsFor(s.type)[0]!, value: s.options?.[0]?.value });
              }}>
                {sources.map((s) => <option key={s.id} value={s.key}>{s.label || s.key}</option>)}
              </select>
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove condition" onClick={() => {
                const rules = cond.rules.filter((_, j) => j !== i);
                onChange(rules.length ? { ...cond, rules } : undefined);
              }}><X /></Button>
            </div>
            {source && (
              <>
                <select className={selectClass} aria-label="Operator" value={rule.op} onChange={(e) => setRule(i, { op: e.target.value as Op, value: undefined })}>
                  {opsFor(source.type).map((op) => <option key={op} value={op}>{OP_LABEL[op]}</option>)}
                </select>
                <ValueInput source={source} rule={rule} onChange={(value) => setRule(i, { value })} />
              </>
            )}
          </div>
        );
      })}

      {cond.rules.length < 10 && sources.length > 0 && (
        <Button type="button" variant="ghost" size="sm" onClick={() => {
          const first = sources[0]!;
          onChange({ ...cond, rules: [...cond.rules, { field: first.key, op: opsFor(first.type)[0]!, value: first.options?.[0]?.value }] });
        }}>
          <Plus /> Add another
        </Button>
      )}
    </div>
  );
}
