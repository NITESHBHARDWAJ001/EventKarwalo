import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { apiMessage } from '../vendor-ui';
import { saveSettings, useAdminMutation, useAdminSettings, type BidVisibility, type MarketplaceRules } from '../vendors.api';
import { useSavedFlash } from '../dashboard/vendor-dashboard-ui';

const VISIBILITY: { id: BidVisibility; label: string; text: string }[] = [
  { id: 'off', label: 'Private', text: 'Vendors see only how many quotations there are and the price range. Nothing about who or what.' },
  { id: 'anonymous', label: 'Anonymous', text: 'Vendors can read the other quotations (items, price, payment plan) but not who sent them.' },
  { id: 'full', label: 'Open', text: 'Vendors see the other quotations and the names of the vendors who sent them.' },
];

interface Draft { bidVisibility: BidVisibility; minAdvance: string; defaultAdvance: string; maxInstallments: string; balanceDays: string; tiers: { days: string; percent: string }[]; kycRequired: boolean }

const toDraft = (r: MarketplaceRules): Draft => ({
  bidVisibility: r.bidVisibility, minAdvance: String(r.minAdvancePercent), defaultAdvance: String(r.defaultAdvancePercent), maxInstallments: String(r.maxInstallments), balanceDays: String(r.balanceDaysBeforeEvent),
  tiers: [...r.refundTiers].sort((a, b) => b.minDaysBefore - a.minDaysBefore).map((t) => ({ days: String(t.minDaysBefore), percent: String(t.percent) })), kycRequired: r.kycRequired,
});

/** Checks the same things the server does, so a mistake is explained next to the field instead of after saving. */
function problem(d: Draft): string | null {
  const n = (s: string) => (s.trim() === '' ? NaN : Number(s));
  const min = n(d.minAdvance), def = n(d.defaultAdvance), max = n(d.maxInstallments), bal = n(d.balanceDays);
  if (!Number.isInteger(min) || min < 0 || min > 100) return 'The smallest first payment must be a whole number from 0 to 100.';
  if (!Number.isInteger(def) || def < 1 || def > 100) return 'The usual first payment must be a whole number from 1 to 100.';
  if (def < min) return 'The usual first payment cannot be below the smallest first payment.';
  if (!Number.isInteger(max) || max < 1 || max > 6) return 'The number of payments must be from 1 to 6.';
  if (!Number.isInteger(bal) || bal < 1 || bal > 60) return 'The balance date must be from 1 to 60 days before the event.';
  const tiers = d.tiers.map((t) => ({ days: n(t.days), percent: n(t.percent) }));
  if (tiers.some((t) => !Number.isInteger(t.days) || t.days < 0 || t.days > 365 || !Number.isInteger(t.percent) || t.percent < 0 || t.percent > 100)) return 'Each refund row needs whole numbers: days from 0 to 365 and a percent from 0 to 100.';
  if (new Set(tiers.map((t) => t.days)).size !== tiers.length) return 'Each refund row needs a different number of days.';
  if (!tiers.some((t) => t.days === 0)) return 'Add a refund row for 0 days: what is returned when the event is very close.';
  const sorted = [...tiers].sort((a, b) => b.days - a.days);
  for (let i = 1; i < sorted.length; i++) if (sorted[i]!.percent > sorted[i - 1]!.percent) return 'A refund cannot grow as the event gets closer.';
  return null;
}

/** The marketplace's own rules: who sees quotations, how payments may be phased, what comes back on a cancellation, and whether vendors must be verified. */
export function RulesAdmin() {
  const settings = useAdminSettings();
  const save = useAdminMutation(saveSettings);
  const [d, setD] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, flash] = useSavedFlash();
  const rules = settings.data?.rules;
  useEffect(() => { if (rules) setD(toDraft(rules)); }, [JSON.stringify(rules)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d || !rules) return null;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD({ ...d, [k]: v });
  const digits = (s: string) => s.replace(/\D/g, '');
  const dirty = JSON.stringify(toDraft(rules)) !== JSON.stringify(d);
  const setTier = (i: number, patch: Partial<Draft['tiers'][number]>) => set('tiers', d.tiers.map((t, n) => (n === i ? { ...t, ...patch } : t)));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const issue = problem(d);
    if (issue) return setError(issue);
    setError(null);
    save.mutate({
      rules: {
        bidVisibility: d.bidVisibility, minAdvancePercent: Number(d.minAdvance), defaultAdvancePercent: Number(d.defaultAdvance), maxInstallments: Number(d.maxInstallments), balanceDaysBeforeEvent: Number(d.balanceDays),
        refundTiers: d.tiers.map((t) => ({ minDaysBefore: Number(t.days), percent: Number(t.percent) })), kycRequired: d.kycRequired,
      },
    }, { onSuccess: flash, onError: (er) => setError(apiMessage(er, 'Could not save the rules.')) });
  };

  const sortedTiers = [...d.tiers].map((t, i) => ({ ...t, i })).sort((a, b) => Number(b.days) - Number(a.days));

  return (
    <form onSubmit={submit} noValidate className="space-y-6 rounded-xl border bg-card p-5 shadow-sm">
      <div><h3 className="text-lg font-semibold">Quotation and payment rules</h3><p className="mt-0.5 text-sm text-muted-foreground">These apply to new quotations and bookings. A booking keeps the payment plan it was agreed on.</p></div>

      <fieldset>
        <legend className="text-sm font-semibold">Can vendors see each other's quotations?</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {VISIBILITY.map((o) => (
            <label key={o.id} className={cn('cursor-pointer rounded-lg border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5')}>
              <input type="radio" name="visibility" className="sr-only" checked={d.bidVisibility === o.id} onChange={() => set('bidVisibility', o.id)} />
              <span className="block font-medium">{o.label}</span><span className="mt-0.5 block text-xs text-muted-foreground">{o.text}</span>
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">Customers always see every quotation sent to them.</p>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold">How customers pay</legend>
        <div className="mt-2 grid items-end gap-4 sm:grid-cols-4">
          <div className="space-y-1.5"><Label htmlFor="r-min">Smallest first payment (%)</Label><Input id="r-min" inputMode="numeric" value={d.minAdvance} onChange={(e) => set('minAdvance', digits(e.target.value))} /></div>
          <div className="space-y-1.5"><Label htmlFor="r-def">Usual first payment (%)</Label><Input id="r-def" inputMode="numeric" value={d.defaultAdvance} onChange={(e) => set('defaultAdvance', digits(e.target.value))} /></div>
          <div className="space-y-1.5"><Label htmlFor="r-max">Most payments</Label><Input id="r-max" inputMode="numeric" value={d.maxInstallments} onChange={(e) => set('maxInstallments', digits(e.target.value))} /></div>
          <div className="space-y-1.5"><Label htmlFor="r-bal">Balance due (days before)</Label><Input id="r-bal" inputMode="numeric" value={d.balanceDays} onChange={(e) => set('balanceDays', digits(e.target.value))} /></div>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">Vendors propose their own plan inside these limits. If they do not, customers pay the usual first payment when they accept and the rest before the event. The vendor receives their share only after the work is done.</p>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold">What a customer gets back if they cancel</legend>
        <p className="mt-0.5 text-xs text-muted-foreground">Based on how many days remain before the event. If the vendor cancels, the customer always gets everything back.</p>
        <ul className="mt-3 space-y-2">
          {sortedTiers.map((t) => (
            <li key={t.i} className="flex flex-wrap items-center gap-2 text-sm">
              <span>With</span><Input aria-label="Days before the event" className="h-8 w-16" inputMode="numeric" value={t.days} onChange={(e) => setTier(t.i, { days: digits(e.target.value) })} />
              <span>or more days to go, return</span><Input aria-label="Percent returned" className="h-8 w-16" inputMode="numeric" value={t.percent} onChange={(e) => setTier(t.i, { percent: digits(e.target.value) })} /><span>%</span>
              {d.tiers.length > 1 && <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove this row" onClick={() => set('tiers', d.tiers.filter((_, n) => n !== t.i))}><Trash2 /></Button>}
            </li>
          ))}
        </ul>
        {d.tiers.length < 6 && <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => set('tiers', [...d.tiers, { days: '', percent: '' }])}><Plus /> Add a row</Button>}
      </fieldset>

      <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
        <div><p className="text-sm font-semibold">Vendors must be verified to send quotations</p><p className="mt-0.5 text-xs text-muted-foreground">They fill in their business details and documents, and you approve them under Verification.</p></div>
        <Switch aria-label="Verification required" checked={d.kycRequired} onCheckedChange={(on) => set('kycRequired', on)} />
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex items-center gap-3"><Button type="submit" disabled={!dirty || save.isPending}>{save.isPending ? 'Saving…' : 'Save rules'}</Button>{saved && <span role="status" className="text-sm text-success">Saved</span>}{dirty && !save.isPending && <span className="text-xs text-muted-foreground">You have unsaved changes.</span>}</div>
    </form>
  );
}
