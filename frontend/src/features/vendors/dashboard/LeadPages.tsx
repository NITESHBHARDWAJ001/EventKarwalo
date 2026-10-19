import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarDays, Clock, MapPin, Users } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { BidStatusChip, budgetText, fmtDate, fmtDateTime, RequestStatusChip, timeLeft } from '@/features/requests/request-ui';
import { useLead, useLeads, useMyBids, usePlaceBid, useWithdrawBid, type Competition } from '@/features/requests/requests.api';
import { cn } from '@/lib/utils';
import { apiMessage, rupees } from '../vendor-ui';
import { useVendor } from './VendorLayout';
import { useSavedFlash } from './vendor-dashboard-ui';
import { ReportButton } from '../vendor-extras-ui';

const competitionText = (c: Competition) => c.count === 0 ? 'No bids yet' : `${c.count} bid${c.count === 1 ? '' : 's'}${c.min != null && c.max != null ? ` · ${c.min === c.max ? rupees(c.min) : `${rupees(c.min)} – ${rupees(c.max)}`}` : ''}`;

export function VendorLeadsPage() {
  const v = useVendor();
  const [tab, setTab] = useState<'leads' | 'bids'>('leads');
  const leads = useLeads();
  const bids = useMyBids();
  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl font-semibold">Leads</h1>
      <p className="mt-1 text-sm text-muted-foreground">Requests from people who need your services in the areas you serve.</p>
      <div className="mt-6 flex gap-1.5" role="tablist">
        {([['leads', 'Open leads', leads.data?.length], ['bids', 'My bids', bids.data?.length]] as const).map(([k, label, n]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn('rounded-full border px-3.5 py-1.5 text-sm font-medium', tab === k ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>{label}{n ? ` (${n})` : ''}</button>
        ))}
      </div>

      <div className="mt-6">
        {tab === 'leads' && (
          <>
            {v.status !== 'ACTIVE' && <p className="mb-4 rounded-md bg-warning/10 px-3 py-2 text-sm">Leads appear once your profile is live.</p>}
            {leads.isPending && <Skeleton className="h-28 rounded-xl" />}
            {leads.isError && <ErrorState message="We couldn't load leads." onRetry={() => void leads.refetch()} />}
            {leads.data && (leads.data.length === 0
              ? <EmptyState title="No open leads right now">Requests that match your services and areas show up here. Adding more service areas widens what you see.</EmptyState>
              : (
                <ul className="space-y-3">
                  {leads.data.map((l) => (
                    <li key={l.id}>
                      <Link to={`/vendor/leads/${l.id}`} className="block rounded-xl border bg-card p-4 shadow-sm transition-shadow hover:shadow-md">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold">{l.title}</p>
                          {l.myBid ? <span className="flex items-center gap-2 text-sm">Your bid {rupees(l.myBid.amount)} <BidStatusChip status={l.myBid.status} /></span> : <span className="text-sm font-medium text-primary">Place a bid</span>}
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">{l.category.name} · {fmtDate(l.eventDate)} · {l.city ?? l.pinCode} · Budget {budgetText(l.budgetMin, l.budgetMax)}</p>
                        <p className="mt-2 text-xs text-muted-foreground">{competitionText(l.competition)} · {timeLeft(l.biddingEndsAt)}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              ))}
          </>
        )}
        {tab === 'bids' && (
          <>
            {bids.isPending && <Skeleton className="h-28 rounded-xl" />}
            {bids.isError && <ErrorState message="We couldn't load your bids." onRetry={() => void bids.refetch()} />}
            {bids.data && (bids.data.length === 0
              ? <EmptyState title="You have not bid yet">Open a lead and send your price. You can change it until bidding closes.</EmptyState>
              : (
                <ul className="space-y-3">
                  {bids.data.map((b) => (
                    <li key={b.id}>
                      <Link to={`/vendor/leads/${b.requirement.id}`} className="block rounded-xl border bg-card p-4 shadow-sm transition-shadow hover:shadow-md">
                        <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{b.requirement.title}</p><BidStatusChip status={b.status} /></div>
                        <p className="mt-1 text-sm text-muted-foreground">{b.requirement.category.name} · {fmtDate(b.requirement.eventDate)}</p>
                        <p className="mt-2 text-sm">Your price <strong>{rupees(b.amount)}</strong>{b.revisions > 0 && <span className="text-muted-foreground"> · revised {b.revisions} time{b.revisions === 1 ? '' : 's'}</span>}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              ))}
          </>
        )}
      </div>
    </div>
  );
}

export function VendorLeadDetailPage() {
  const { id = '' } = useParams();
  const { data: l, isPending, isError, refetch } = useLead(id);
  const place = usePlaceBid(id);
  const withdraw = useWithdrawBid(id);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, flash] = useSavedFlash();
  const [confirm, setConfirm] = useState(false);
  const bidKey = l?.myBid ? `${l.myBid.id}:${l.myBid.amount}:${l.myBid.note}:${l.myBid.status}` : 'none';
  useEffect(() => { setAmount(l?.myBid && l.myBid.status !== 'WITHDRAWN' ? String(l.myBid.amount) : ''); setNote(l?.myBid?.note ?? ''); }, [bidKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isPending) return <Skeleton className="h-48 max-w-3xl rounded-xl" />;
  if (isError || !l) return <ErrorState message="We couldn't find this request. It may not be meant for you." onRetry={() => void refetch()} />;
  const b = l.myBid;
  const n = Number(amount);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isInteger(n) || n <= 0) return setError('Enter your price in whole rupees.');
    setError(null);
    place.mutate({ amount: n, note: note.trim() || null }, { onSuccess: flash, onError: (er) => setError(apiMessage(er, 'Could not save your bid.')) });
  };

  return (
    <div className="max-w-3xl">
      <Link to="/vendor/leads" className="text-xs text-muted-foreground hover:text-foreground">← Leads</Link>
      <div className="mt-1 flex flex-wrap items-center gap-3"><h1 className="text-3xl font-semibold">{l.title}</h1><RequestStatusChip status={l.status} /></div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
        <li className="flex items-center gap-1.5"><CalendarDays className="size-4" />{fmtDate(l.eventDate)}</li>
        <li className="flex items-center gap-1.5"><MapPin className="size-4" />{[l.city, l.pinCode].filter(Boolean).join(' · ')}</li>
        {l.guestCount != null && <li className="flex items-center gap-1.5"><Users className="size-4" />{l.guestCount} guests</li>}
        <li>{l.category.name} · Budget {budgetText(l.budgetMin, l.budgetMax)}</li>
        <li>Posted by {l.postedBy}</li>
        <li><ReportButton targetType="REQUIREMENT" target={id} title="Report this request" label="Report this request" /></li>
      </ul>
      {l.details && <p className="mt-4 max-w-prose whitespace-pre-line text-sm">{l.details}</p>}

      <section className="mt-8 rounded-xl border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Your bid</h2>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Clock className="size-4" />{l.canBid ? `${timeLeft(l.biddingEndsAt)} (closes ${fmtDateTime(l.biddingEndsAt)})` : 'Bidding is closed'}</p>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Competition: {competitionText(l.competition)}. You cannot see who else has bid.</p>

        {b && b.status !== 'ACTIVE' && b.status !== 'WITHDRAWN' && <p className="mt-4 flex items-center gap-2 text-sm">Your bid of <strong>{rupees(b.amount)}</strong> <BidStatusChip status={b.status} /></p>}
        {b?.status === 'ACCEPTED' && <p className="mt-3 rounded-md bg-success/10 px-3 py-2 text-sm">You were chosen. <Link to="/vendor/messages" className="font-medium text-primary hover:underline">Open your messages</Link> to confirm the details.</p>}

        {l.canBid ? (
          <form onSubmit={submit} noValidate className="mt-4 space-y-4">
            <div className="space-y-1.5 sm:max-w-xs"><Label htmlFor="b-amt">{b && b.status === 'ACTIVE' ? 'Change your price (₹)' : 'Your price (₹)'}</Label><Input id="b-amt" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="b-note">What is included <span className="font-normal text-muted-foreground">(optional)</span></Label><Textarea id="b-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Equipment, hours, team, extras. No phone numbers or links." /></div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={place.isPending}>{place.isPending ? 'Saving…' : b && b.status === 'ACTIVE' ? 'Update bid' : 'Send bid'}</Button>
              {b?.status === 'ACTIVE' && <Button type="button" variant="ghost" className="text-destructive" onClick={() => setConfirm(true)}>Withdraw</Button>}
              {saved && <span role="status" className="text-sm text-success">Saved</span>}
            </div>
          </form>
        ) : (b?.status === 'ACTIVE' && <p className="mt-4 text-sm text-muted-foreground">Your bid of <strong>{rupees(b.amount)}</strong> is with the customer.</p>)}

        {b && b.revisions.length > 1 && (
          <div className="mt-6 border-t pt-4">
            <h3 className="text-sm font-semibold">Price history</h3>
            <ol className="mt-2 space-y-1 text-sm text-muted-foreground">{b.revisions.map((r, i) => <li key={i}>{fmtDateTime(r.createdAt)} · {rupees(r.amount)}{i === 0 && ' (first bid)'}</li>)}</ol>
          </div>
        )}
      </section>

      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Withdraw your bid?" description="The customer will no longer see it. You can bid again while bidding is open." confirmLabel="Withdraw" pending={withdraw.isPending}
        onConfirm={() => withdraw.mutate(undefined, { onSettled: () => setConfirm(false), onError: (e) => setError(apiMessage(e)) })} />
    </div>
  );
}
