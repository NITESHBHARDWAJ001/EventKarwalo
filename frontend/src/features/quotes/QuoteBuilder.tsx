import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { selectClass } from '@/features/vendors/dashboard/vendor-dashboard-ui';
import { rupees } from '@/features/vendors/vendor-ui';
import { cn } from '@/lib/utils';
import { defaultPlan, draftSubtotal, draftTotal, fmtDue, lineTotal, planAmounts, UNIT_OPTIONS, type QuoteDraft, type QuoteRules } from './quotes.api';

const MAX_ITEMS = 15;
const digits = (s: string) => s.replace(/\D/g, '');

/** A short list of phrases, such as what is included. */
function PhraseList({ id, label, hint, max, values, onChange }: { id: string; label: string; hint: string; max: number; values: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState('');
  const add = () => {
    const t = text.trim();
    if (!t || values.length >= max) return;
    onChange([...values, t]); setText('');
  };
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label} <span className="font-normal text-muted-foreground">(optional)</span></Label>
      {values.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {values.map((v, i) => (
            <li key={`${v}-${i}`} className="inline-flex items-center gap-1 rounded-full border bg-muted/50 py-0.5 pr-1 pl-2.5 text-xs">
              {v}
              <button type="button" aria-label={`Remove ${v}`} className="rounded-full p-0.5 hover:bg-muted" onClick={() => onChange(values.filter((_, n) => n !== i))}><X className="size-3" /></button>
            </li>
          ))}
        </ul>
      )}
      {values.length < max && (
        <div className="flex gap-2">
          <Input id={id} maxLength={80} value={text} placeholder={hint} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
          <Button type="button" variant="outline" onClick={add} disabled={!text.trim()}>Add</Button>
        </div>
      )}
    </div>
  );
}

/**
 * Everything a vendor puts in a quotation: the things they offer and what each costs, what is and is not included, how long it stays valid,
 * and how they would like to be paid (an advance, then the balance, or in phases). Used for a bid on a request and for an offer in a chat.
 * The server works out the real totals; the figures here are a preview.
 */
export function QuoteBuilder({ draft, onChange, rules, eventDate, idPrefix = 'q' }: { draft: QuoteDraft; onChange: (d: QuoteDraft) => void; rules: QuoteRules | undefined; eventDate?: string; idPrefix?: string }) {
  const set = <K extends keyof QuoteDraft>(k: K, v: QuoteDraft[K]) => onChange({ ...draft, [k]: v });
  const setItem = (n: number, patch: Partial<QuoteDraft['items'][number]>) => set('items', draft.items.map((it, i) => (i === n ? { ...it, ...patch } : it)));
  const setStep = (n: number, patch: Partial<QuoteDraft['schedule'][number]>) => set('schedule', draft.schedule.map((s, i) => (i === n ? { ...s, ...patch } : s)));

  const subtotal = draftSubtotal(draft);
  const total = draftTotal(draft);
  const percents = draft.schedule.map((s) => Number(s.percent) || 0);
  const planTotal = percents.reduce((a, b) => a + b, 0);
  const amounts = total > 0 ? planAmounts(total, percents) : percents.map(() => 0);
  const maxSteps = rules?.maxInstallments ?? 4;
  const eventDay = eventDate ? new Date(eventDate) : null;

  const presets: { id: string; label: string; plan: QuoteDraft['schedule'] }[] = rules ? [
    { id: 'default', label: `${rules.defaultAdvancePercent}% now, rest later`, plan: defaultPlan(rules) },
    { id: 'upfront', label: 'All at once', plan: [{ label: 'Full payment', percent: '100', daysBeforeEvent: '' }] },
    ...(maxSteps >= 3 && rules.minAdvancePercent <= 30 ? [{ id: 'three', label: '3 payments', plan: [{ label: 'Advance', percent: '30', daysBeforeEvent: '' }, { label: 'Second payment', percent: '40', daysBeforeEvent: '14' }, { label: 'Balance', percent: '30', daysBeforeEvent: String(rules.balanceDaysBeforeEvent) }] }] : []),
  ] : [];

  return (
    <div className="space-y-6">
      {/* ---------------------------------------------------------- items */}
      <section aria-labelledby={`${idPrefix}-items`}>
        <h3 id={`${idPrefix}-items`} className="text-sm font-semibold">What you are offering</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">List each thing with its price, so the customer can compare quotations line by line.</p>
        <ul className="mt-3 space-y-3">
          {draft.items.map((it, n) => (
            <li key={n} className="rounded-lg border bg-muted/20 p-3">
              <div className="grid gap-3 sm:grid-cols-[1fr_5.5rem_8.5rem_7rem]">
                <div className="space-y-1 sm:col-span-1"><Label htmlFor={`${idPrefix}-n${n}`} className="text-xs">Item</Label><Input id={`${idPrefix}-n${n}`} maxLength={80} value={it.name} placeholder="e.g. DJ and MC, 5 hours" onChange={(e) => setItem(n, { name: e.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor={`${idPrefix}-q${n}`} className="text-xs">Quantity</Label><Input id={`${idPrefix}-q${n}`} inputMode="numeric" value={it.quantity} onChange={(e) => setItem(n, { quantity: digits(e.target.value) })} /></div>
                <div className="space-y-1"><Label htmlFor={`${idPrefix}-u${n}`} className="text-xs">Priced</Label>
                  <select id={`${idPrefix}-u${n}`} className={selectClass} value={it.unit} onChange={(e) => setItem(n, { unit: e.target.value as typeof it.unit })}>{UNIT_OPTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                <div className="space-y-1"><Label htmlFor={`${idPrefix}-p${n}`} className="text-xs">Price (₹)</Label><Input id={`${idPrefix}-p${n}`} inputMode="numeric" value={it.unitPrice} onChange={(e) => setItem(n, { unitPrice: digits(e.target.value) })} /></div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Input aria-label={`Note for item ${n + 1}`} className="h-8 min-w-0 flex-1 basis-48 text-xs" maxLength={200} value={it.description} placeholder="A short note (optional)" onChange={(e) => setItem(n, { description: e.target.value })} />
                <span className="text-sm font-medium tabular-nums">{rupees(lineTotal(it))}</span>
                {draft.items.length > 1 && <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove item ${n + 1}`} onClick={() => set('items', draft.items.filter((_, i) => i !== n))}><Trash2 /></Button>}
              </div>
            </li>
          ))}
        </ul>
        {draft.items.length < MAX_ITEMS && (
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => set('items', [...draft.items, { name: '', description: '', quantity: '1', unit: 'FIXED', unitPrice: '' }])}><Plus /> Add an item</Button>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="space-y-1 sm:max-w-[12rem]"><Label htmlFor={`${idPrefix}-disc`} className="text-xs">Discount (₹) <span className="font-normal text-muted-foreground">optional</span></Label><Input id={`${idPrefix}-disc`} inputMode="numeric" value={draft.discount} onChange={(e) => set('discount', digits(e.target.value))} /></div>
          <dl className="space-y-0.5 text-right text-sm" aria-live="polite">
            {draft.discount && Number(draft.discount) > 0 && <div className="flex justify-between gap-6 text-muted-foreground"><dt>Items</dt><dd className="tabular-nums">{rupees(subtotal)}</dd></div>}
            {draft.discount && Number(draft.discount) > 0 && <div className="flex justify-between gap-6 text-muted-foreground"><dt>Discount</dt><dd className="tabular-nums">− {rupees(Number(draft.discount))}</dd></div>}
            <div className="flex justify-between gap-6 font-heading text-xl font-semibold"><dt>Total</dt><dd className="tabular-nums">{rupees(Math.max(0, total))}</dd></div>
          </dl>
        </div>
      </section>

      {/* ---------------------------------------------------------- inclusions */}
      <div className="grid gap-5 sm:grid-cols-2">
        <PhraseList id={`${idPrefix}-inc`} label="Included" hint="e.g. Setup and sound check" max={12} values={draft.inclusions} onChange={(v) => set('inclusions', v)} />
        <PhraseList id={`${idPrefix}-exc`} label="Not included" hint="e.g. Travel outside the city" max={8} values={draft.exclusions} onChange={(v) => set('exclusions', v)} />
      </div>
      <div className="space-y-1.5"><Label htmlFor={`${idPrefix}-terms`}>Terms <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Textarea id={`${idPrefix}-terms`} rows={3} maxLength={800} value={draft.terms} onChange={(e) => set('terms', e.target.value)} placeholder="Overtime, set-up time, what you need from the customer. No phone numbers or links." /></div>
      <div className="space-y-1.5 sm:max-w-xs"><Label htmlFor={`${idPrefix}-valid`}>Valid for (days)</Label>
        <Input id={`${idPrefix}-valid`} inputMode="numeric" value={draft.validDays} onChange={(e) => set('validDays', digits(e.target.value))} placeholder="No limit" />
        <p className="text-xs text-muted-foreground">After this the customer can no longer accept it. You can send a fresh one any time.</p></div>

      {/* ---------------------------------------------------------- payment plan */}
      <section aria-labelledby={`${idPrefix}-plan`} className="rounded-lg border p-4">
        <h3 id={`${idPrefix}-plan`} className="text-sm font-semibold">How you would like to be paid</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          The customer pays the first part when they accept, and the rest by the dates you set. Money is held by Event Karwalo until the work is done.
          {rules && <> The first payment must be at least {rules.minAdvancePercent}% and you can have up to {rules.maxInstallments} payments.</>}
        </p>
        {presets.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Payment plan shortcuts">
            {presets.map((p) => <Button key={p.id} type="button" size="sm" variant="outline" onClick={() => set('schedule', p.plan)}>{p.label}</Button>)}
          </div>
        )}
        <ol className="mt-3 space-y-2">
          {draft.schedule.map((s, n) => {
            const date = n > 0 && eventDay && Number(s.daysBeforeEvent) > 0 ? new Date(eventDay.getTime() - Number(s.daysBeforeEvent) * 86_400_000) : null;
            return (
              <li key={n} className="grid grid-cols-[1fr_4.5rem] items-end gap-x-3 gap-y-2 rounded-lg bg-muted/30 p-3 sm:grid-cols-[1fr_5rem_8rem_6.5rem]">
                <div className="space-y-1"><Label htmlFor={`${idPrefix}-sl${n}`} className="text-xs">Payment {n + 1}</Label><Input id={`${idPrefix}-sl${n}`} maxLength={40} value={s.label} onChange={(e) => setStep(n, { label: e.target.value })} /></div>
                <div className="space-y-1"><Label htmlFor={`${idPrefix}-sp${n}`} className="text-xs">Percent</Label><Input id={`${idPrefix}-sp${n}`} inputMode="numeric" value={s.percent} onChange={(e) => setStep(n, { percent: digits(e.target.value) })} /></div>
                <div className="space-y-1">
                  <Label htmlFor={`${idPrefix}-sd${n}`} className="text-xs">Due</Label>
                  {n === 0
                    ? <p id={`${idPrefix}-sd${n}`} className="flex h-9 items-center text-sm text-muted-foreground">When accepted</p>
                    : <div className="flex items-center gap-1.5"><Input id={`${idPrefix}-sd${n}`} inputMode="numeric" className="w-16" value={s.daysBeforeEvent} onChange={(e) => setStep(n, { daysBeforeEvent: digits(e.target.value) })} /><span className="text-xs text-muted-foreground">days before</span></div>}
                </div>
                <div className="flex items-center justify-between gap-2 text-sm sm:justify-end">
                  <span className="font-medium tabular-nums">{rupees(amounts[n] ?? 0)}</span>
                  {n > 0 && <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove payment ${n + 1}`} onClick={() => set('schedule', draft.schedule.filter((_, i) => i !== n))}><Trash2 /></Button>}
                </div>
                {date && <p className="col-span-full -mt-1 text-xs text-muted-foreground">Due about {date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, for an event on {eventDay!.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}.</p>}
              </li>
            );
          })}
        </ol>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          {draft.schedule.length < maxSteps
            ? <Button type="button" variant="outline" size="sm" onClick={() => set('schedule', [...draft.schedule, { label: `Payment ${draft.schedule.length + 1}`, percent: '', daysBeforeEvent: '' }])}><Plus /> Add a payment</Button>
            : <span className="text-xs text-muted-foreground">You have reached the most payments allowed.</span>}
          <p role="status" className={cn('text-sm font-medium', planTotal === 100 ? 'text-success' : 'text-destructive')}>{planTotal === 100 ? 'Adds up to 100%' : `Adds up to ${planTotal}%. It must be 100%`}</p>
        </div>
        {draft.schedule.length > 1 && <p className="mt-2 text-xs text-muted-foreground">{draft.schedule.slice(1).map((s, i) => `${s.label || `Payment ${i + 2}`}: ${fmtDue(Number(s.daysBeforeEvent) || null)}`).join(' · ')}</p>}
      </section>
    </div>
  );
}
