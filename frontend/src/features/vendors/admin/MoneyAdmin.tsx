import { useEffect, useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { fmtDate } from '@/features/requests/request-ui';
import { revealPayoutAccount } from '../extras.api';
import { apiMessage, rupees } from '../vendor-ui';
import {
  markPayoutPaid, resolveBooking, saveSettings, useAdminBookings, useAdminMutation, useAdminPayouts, useAdminSettings, useFinance,
} from '../vendors.api';

const Stat = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <div className="rounded-xl border bg-card p-4 shadow-sm"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 font-heading text-2xl font-semibold">{value}</p>{hint && <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>}</div>
);

function Disputes() {
  const rows = useAdminBookings('DISPUTED');
  const resolve = useAdminMutation(resolveBooking);
  const [error, setError] = useState<string | null>(null);
  if (!rows.data?.length) return <p className="text-sm text-muted-foreground">No disputes to decide.</p>;
  return (
    <ul className="space-y-3">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {rows.data.map((b) => (
        <li key={b.id} className="rounded-xl border bg-card p-4 shadow-sm">
          <p className="font-semibold">{b.title} <span className="font-normal text-muted-foreground">· {rupees(b.amount)} held</span></p>
          <p className="text-xs text-muted-foreground">{b.customer} to {b.vendor} · event {fmtDate(b.eventDate)}</p>
          <p className="mt-2 rounded-md bg-muted px-3 py-2 text-sm"><strong>{b.disputedBy === 'customer' ? 'Customer' : 'Vendor'}:</strong> {b.disputeReason}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: b.id, action: 'RELEASE' }, { onError: (e) => setError(apiMessage(e)) })}>Release to vendor ({rupees(b.vendorAmount)})</Button>
            <Button size="sm" variant="outline" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: b.id, action: 'REFUND' }, { onError: (e) => setError(apiMessage(e)) })}>Refund customer</Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The full payout details, only when about to send the money. Each look is written to the audit log. */
function RevealAccount({ payoutId }: { payoutId: string }) {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof revealPayoutAccount>>>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (info) {
    return (
      <div className="basis-full rounded-md bg-muted px-3 py-2 text-sm">
        <p><strong>{info.holderName}</strong> · {info.method === 'UPI' ? `UPI ${info.upiId}` : `A/c ${info.accountNumber} · IFSC ${info.ifsc}${info.bankName ? ` · ${info.bankName}` : ''}`}</p>
        <button type="button" className="mt-1 text-xs text-primary hover:underline" onClick={() => setInfo(null)}>Hide</button>
      </div>
    );
  }
  return (
    <>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setBusy(true); setError(null); revealPayoutAccount(payoutId).then((a) => (a ? setInfo(a) : setError('This vendor has not added payout details yet.'))).catch((e) => setError(apiMessage(e, 'No payout details on file.'))).finally(() => setBusy(false)); }}>Show account</Button>
      {error && <p role="alert" className="basis-full text-xs text-destructive">{error}</p>}
    </>
  );
}

function Payouts() {
  const rows = useAdminPayouts('PENDING');
  const paid = useAdminMutation(markPayoutPaid);
  const [refs, setRefs] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  if (!rows.data?.length) return <p className="text-sm text-muted-foreground">No payouts waiting.</p>;
  return (
    <ul className="space-y-2">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {rows.data.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3 shadow-sm">
          <div className="min-w-0 flex-1 basis-48"><p className="text-sm font-medium">{p.vendor}</p><p className="text-xs text-muted-foreground">{p.title}</p></div>
          <p className="font-semibold">{rupees(p.amount)}</p>
          <RevealAccount payoutId={p.id} />
          <Input aria-label={`Bank reference for ${p.vendor}`} className="w-44" placeholder="Bank reference (UTR)" value={refs[p.id] ?? ''} onChange={(e) => setRefs((r) => ({ ...r, [p.id]: e.target.value }))} />
          <Button size="sm" disabled={paid.isPending || (refs[p.id] ?? '').trim().length < 2} onClick={() => paid.mutate({ id: p.id, reference: refs[p.id]!.trim() }, { onError: (e) => setError(apiMessage(e)) })}>Mark paid</Button>
        </li>
      ))}
    </ul>
  );
}

/** Commission, the payments switch, the platform's numbers, disputes to decide and payouts to send. */
export function MoneyAdmin() {
  const settings = useAdminSettings();
  const finance = useFinance();
  const save = useAdminMutation(saveSettings);
  const [pct, setPct] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (settings.data) setPct(String(settings.data.commissionBps / 100)); }, [settings.data?.commissionBps]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = settings.data;
  const f = finance.data;

  return (
    <section className="space-y-6">
      <h2 className="text-xl font-semibold">Money</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-semibold">Payments are {s?.payments.open ? 'open' : 'closed'}{s?.payments.test && <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning"><FlaskConical className="size-3" />Test mode</span>}</p>
              <p className="text-sm text-muted-foreground">{!s?.payments.providerConfigured ? 'No payment gateway is connected yet, so payments cannot be opened.' : s.payments.test ? 'Bookings are marked paid without charging anyone. For development only.' : 'Customers can pay for bookings on the platform.'}</p>
            </div>
            <Switch aria-label="Payments open" checked={s?.payments.flagOn ?? false} disabled={!s || !s.payments.providerConfigured || save.isPending} onCheckedChange={(on) => save.mutate({ paymentsEnabled: on })} />
          </div>
        </div>
        <form className="rounded-xl border bg-card p-5 shadow-sm" onSubmit={(e) => {
          e.preventDefault();
          const n = Number(pct);
          const max = (s?.maxCommissionBps ?? 5000) / 100;
          if (!Number.isFinite(n) || n < 0 || n > max) return setError(`Enter a number between 0 and ${max}.`);
          setError(null);
          save.mutate({ commissionBps: Math.round(n * 100) }, { onError: (er) => setError(apiMessage(er)) });
        }}>
          <label htmlFor="commission" className="font-semibold">Platform commission</label>
          <p className="text-sm text-muted-foreground">Taken from the price of each booking. Existing bookings keep the rate they were agreed at.</p>
          <div className="mt-3 flex items-center gap-2"><Input id="commission" className="w-24" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} /><span className="text-sm">%</span><Button type="submit" size="sm" variant="outline" disabled={save.isPending}>Save</Button></div>
          {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
        </form>
      </div>

      {f && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <Stat label="Commission earned" value={rupees(f.commissionEarned)} hint="From completed bookings" />
          <Stat label="Held for customers" value={rupees(f.heldInEscrow)} hint="Paid, work not done yet" />
          <Stat label="Owed to vendors" value={rupees(f.payoutsPending)} hint="Completed, not paid out" />
          <Stat label="Paid out" value={rupees(f.payoutsPaid)} />
          <Stat label="Completed volume" value={rupees(f.completedVolume)} />
          <Stat label="In dispute" value={rupees(f.disputedAmount)} hint={`${f.counts.DISPUTED ?? 0} booking${(f.counts.DISPUTED ?? 0) === 1 ? '' : 's'}`} />
        </div>
      )}

      <div className="space-y-3"><h3 className="font-semibold">Disputes to decide</h3><Disputes /></div>
      <div className="space-y-3"><h3 className="font-semibold">Payouts to send</h3><p className="text-sm text-muted-foreground">Send the money to the vendor from your bank, then record the reference here.</p><Payouts /></div>
    </section>
  );
}
