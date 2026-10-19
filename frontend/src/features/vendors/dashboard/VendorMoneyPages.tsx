import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Banknote, Clock, Landmark, Lock, ShieldCheck, Trash2, Wallet } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { apiMessage, rupees } from '../vendor-ui';
import { useEarnings, useRemovePayoutAccount, useSavePayoutAccount, type PayoutAccountInput } from '../extras.api';
import { useSavedFlash } from './vendor-dashboard-ui';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function Stat({ icon: Icon, label, value, hint, tone }: { icon: typeof Wallet; label: string; value: number; hint: string; tone?: 'good' | 'wait' }) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex items-center gap-2 text-sm text-muted-foreground"><Icon className={cn('size-4', tone === 'good' && 'text-success', tone === 'wait' && 'text-warning')} />{label}</div>
      <p className="mt-1 font-heading text-2xl font-semibold">{rupees(value)}</p>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

// ------------------------------------------------------------------ where to send the money

function PayoutDetails({ current }: { current: { method: 'UPI' | 'BANK'; holderName: string; hint: string } | null }) {
  const save = useSavePayoutAccount();
  const remove = useRemovePayoutAccount();
  const [editing, setEditing] = useState(!current);
  const [confirm, setConfirm] = useState(false);
  const [method, setMethod] = useState<'UPI' | 'BANK'>(current?.method ?? 'UPI');
  const [f, setF] = useState({ holderName: current?.holderName ?? '', upiId: '', accountNumber: '', ifsc: '', bankName: '' });
  const [error, setError] = useState<string | null>(null);
  const [saved, flash] = useSavedFlash();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const body: PayoutAccountInput = method === 'UPI'
      ? { method, holderName: f.holderName, upiId: f.upiId }
      : { method, holderName: f.holderName, accountNumber: f.accountNumber, ifsc: f.ifsc, ...(f.bankName ? { bankName: f.bankName } : {}) };
    try { await save.mutateAsync(body); flash(); setEditing(false); setF((p) => ({ ...p, upiId: '', accountNumber: '', ifsc: '', bankName: '' })); }
    catch (err) { setError(apiMessage(err, 'Could not save your payout details.')); }
  };

  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><Landmark className="size-4" />Where we send your money</h2>
        {saved && <span className="text-sm text-success">Saved</span>}
      </div>
      {current && !editing ? (
        <div className="mt-3 space-y-3">
          <p className="text-sm"><span className="font-medium">{current.holderName}</span><br /><span className="text-muted-foreground">{current.hint}</span></p>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="size-3.5" />Stored encrypted. Only the Event Karwalo team can see the full details, and only when sending a payout.</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Change</Button>
            <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setConfirm(true)}><Trash2 />Remove</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="mt-3 space-y-4">
          {!current && <p className="rounded-md bg-warning/10 px-3 py-2 text-sm">Add these before your first job is paid out. We cannot send money without them.</p>}
          <div className="inline-flex rounded-lg border p-0.5 text-sm" role="tablist" aria-label="Payout method">
            {(['UPI', 'BANK'] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={method === m} onClick={() => setMethod(m)}
                className={cn('rounded-md px-4 py-1.5 font-medium transition-colors', method === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
                {m === 'UPI' ? 'UPI' : 'Bank account'}
              </button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="po-name">Name on the account</Label><Input id="po-name" value={f.holderName} onChange={set('holderName')} maxLength={80} autoComplete="off" required /></div>
            {method === 'UPI' ? (
              <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="po-upi">UPI id</Label><Input id="po-upi" value={f.upiId} onChange={set('upiId')} placeholder="name@bank" autoComplete="off" required /></div>
            ) : (
              <>
                <div className="space-y-1.5"><Label htmlFor="po-acc">Account number</Label><Input id="po-acc" inputMode="numeric" value={f.accountNumber} onChange={set('accountNumber')} autoComplete="off" required /></div>
                <div className="space-y-1.5"><Label htmlFor="po-ifsc">IFSC code</Label><Input id="po-ifsc" value={f.ifsc} onChange={(e) => setF((p) => ({ ...p, ifsc: e.target.value.toUpperCase() }))} placeholder="HDFC0001234" maxLength={11} autoComplete="off" required /></div>
                <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="po-bank">Bank name (optional)</Label><Input id="po-bank" value={f.bankName} onChange={set('bankName')} maxLength={60} /></div>
              </>
            )}
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save payout details'}</Button>
            {current && <Button type="button" variant="ghost" onClick={() => { setEditing(false); setError(null); }}>Cancel</Button>}
          </div>
        </form>
      )}
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Remove payout details?" confirmLabel="Remove" pending={remove.isPending}
        description="Payouts that are waiting will not be sent until you add details again."
        onConfirm={() => void remove.mutateAsync().then(() => { setConfirm(false); setEditing(true); })} />
    </section>
  );
}

// ------------------------------------------------------------------ page

export function VendorEarningsPage() {
  const { data, isPending, isError, refetch } = useEarnings();
  if (isPending) return <div className="max-w-3xl space-y-4"><Skeleton className="h-10 w-48" /><div className="grid gap-3 sm:grid-cols-2"><Skeleton className="h-28 rounded-xl" /><Skeleton className="h-28 rounded-xl" /></div></div>;
  if (isError) return <ErrorState message="We couldn't load your earnings." onRetry={() => void refetch()} />;
  const t = data.totals;
  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-3xl font-semibold">Earnings</h1>
        <p className="mt-1 text-sm text-muted-foreground">What you earn after the platform fee. Customers pay Event Karwalo; we release your share once the work is done.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Stat icon={Banknote} tone="good" label="Paid to you" value={t.paidOut} hint="Already sent to your account" />
        <Stat icon={Clock} tone="wait" label="On its way" value={t.onItsWay} hint="Released, waiting for our team to send it" />
        <Stat icon={ShieldCheck} label="Held until the job is done" value={t.held} hint="Customer has paid; released after the event" />
        <Stat icon={Wallet} label="Waiting for customers to pay" value={t.awaitingCustomerPayment} hint="Offers accepted but not paid yet" />
      </div>
      <p className="text-sm text-muted-foreground">Platform fees on released jobs so far: <strong className="text-foreground">{rupees(t.platformFees)}</strong>. Total earned: <strong className="text-foreground">{rupees(t.lifetimeEarned)}</strong>.</p>

      <PayoutDetails current={data.payoutAccount} />

      {data.held.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Held for upcoming jobs</h2>
          <ul className="divide-y rounded-xl border bg-card">
            {data.held.map((h) => (
              <li key={h.id}><Link to={`/vendor/bookings/${h.id}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-muted/50">
                <span className="min-w-0"><span className="block truncate font-medium">{h.title}</span><span className="text-xs text-muted-foreground">Event on {day(h.eventDate)}{h.disputed && ' · in dispute'}</span></span>
                <span className="font-medium">{rupees(h.amount)}</span>
              </Link></li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-3 font-semibold">Payouts</h2>
        {data.payouts.length === 0 ? <EmptyState title="No payouts yet">After a customer confirms a finished job, your payout shows up here.</EmptyState> : (
          <ul className="divide-y rounded-xl border bg-card">
            {data.payouts.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.title}</span>
                  <span className="text-xs text-muted-foreground">Job {rupees(p.jobPrice)} − fee {rupees(p.platformFee)} · {p.status === 'PAID' ? `sent ${p.paidAt ? day(p.paidAt) : ''}${p.reference ? ` · ref ${p.reference}` : ''}` : `released ${day(p.createdAt)}`}</span>
                </span>
                <span className="text-right"><span className="block font-medium">{rupees(p.amount)}</span><span className={cn('text-xs', p.status === 'PAID' ? 'text-success' : 'text-warning')}>{p.status === 'PAID' ? 'Paid' : 'On its way'}</span></span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
