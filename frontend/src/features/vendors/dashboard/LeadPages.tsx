import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BadgeCheck, CalendarDays, Clock, Eye, MapPin, ShieldAlert, Users } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { BidStatusChip, budgetText, fmtDate, fmtDateTime, RequestStatusChip, timeLeft } from '@/features/requests/request-ui';
import { useLead, useLeads, useMyBids, usePlaceBid, useWithdrawBid, type Competition, type LeadDetail } from '@/features/requests/requests.api';
import { QuoteBuilder } from '@/features/quotes/QuoteBuilder';
import { QuoteView } from '@/features/quotes/QuoteView';
import { checkDraft, draftFrom, emptyDraft, toPayload, useQuoteRules, type QuoteDraft } from '@/features/quotes/quotes.api';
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
        {([['leads', 'Open leads', leads.data?.length], ['bids', 'My quotations', bids.data?.length]] as const).map(([k, label, n]) => (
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
                          {l.myBid ? <span className="flex items-center gap-2 text-sm">Your quotation {rupees(l.myBid.amount)} <BidStatusChip status={l.myBid.status} /></span> : <span className="text-sm font-medium text-primary">Send a quotation</span>}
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
            {bids.isError && <ErrorState message="We couldn't load your quotations." onRetry={() => void bids.refetch()} />}
            {bids.data && (bids.data.length === 0
              ? <EmptyState title="You have not sent a quotation yet">Open a lead and send your quotation with what you offer and its price. You can revise it until bidding closes.</EmptyState>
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

/** Someone who is not verified yet cannot send quotations: say so, and show the way. */
export function VerificationNotice({ className }: { className?: string }) {
  return (
    <div role="status" className={cn('flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm', className)}>
      <span className="flex items-start gap-2"><ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />Complete your verification to send quotations. It takes a few minutes, and an admin reviews it.</span>
      <Button size="sm" render={<Link to="/vendor/verification" />} nativeButton={false}>Verify my business</Button>
    </div>
  );
}

function OthersPanel({ l }: { l: LeadDetail }) {
  if (!l.others) return <p className="mt-1 text-sm text-muted-foreground">Competition: {competitionText(l.competition)}. You cannot see who else has bid.</p>;
  return (
    <div className="mt-4 rounded-lg border bg-muted/20 p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><Eye className="size-4 text-primary" />What other vendors quoted</h3>
      <p className="mt-0.5 text-xs text-muted-foreground">{l.visibility === 'full' ? 'The platform shows who sent each quotation.' : 'The platform shows the quotations without saying who sent them.'} Use it to price fairly. Do not copy someone else's work.</p>
      {l.others.length === 0
        ? <p className="mt-3 text-sm text-muted-foreground">No other quotations yet.</p>
        : (
          <ul className="mt-3 space-y-2">
            {l.others.map((o, i) => (
              <li key={i} className="rounded-lg border bg-card p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">
                    {o.vendor ? <>{o.vendor.businessName}{o.vendor.verified && <BadgeCheck className="ml-1 inline size-4 text-success" aria-label="Verified" />}</> : `Vendor ${i + 1}`}
                    {o.lowest && l.others!.length > 1 && <span className="ml-2 rounded-full bg-success/12 px-2 py-0.5 text-xs font-medium text-success">Lowest</span>}
                  </p>
                  <p className="font-heading text-lg font-semibold">{rupees(o.amount)}</p>
                </div>
                {o.summary && <p className="mt-1 text-xs text-muted-foreground">{o.summary.items.join(' · ')}</p>}
                <p className="mt-1 text-xs text-muted-foreground">
                  {o.summary ? `${o.summary.inclusions} included · ${o.summary.payments} payment${o.summary.payments === 1 ? '' : 's'} · ` : ''}
                  {o.vendor?.ratingAvg != null && o.vendor.ratingCount ? `${o.vendor.ratingAvg.toFixed(1)}★ (${o.vendor.ratingCount}) · ` : ''}
                  {o.revisions > 0 ? `revised ${o.revisions} time${o.revisions === 1 ? '' : 's'} · ` : ''}updated {fmtDateTime(o.updatedAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

export function VendorLeadDetailPage() {
  const { id = '' } = useParams();
  const { data: l, isPending, isError, refetch } = useLead(id);
  const rules = useQuoteRules();
  const place = usePlaceBid(id);
  const withdraw = useWithdrawBid(id);
  const [draft, setDraft] = useState<QuoteDraft | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, flash] = useSavedFlash();
  const [confirm, setConfirm] = useState(false);
  const bidKey = l?.myBid ? `${l.myBid.id}:${l.myBid.amount}:${l.myBid.note}:${l.myBid.status}:${JSON.stringify(l.myBid.details)}` : 'none';
  const ready = Boolean(l && rules.data);
  useEffect(() => {
    if (!l || !rules.data) return;
    const b = l.myBid;
    if (b && b.status !== 'WITHDRAWN') {
      // A bid from before itemised quotations was only a price: open it as one line the vendor can break down.
      setDraft(b.details ? draftFrom(b.details) : { ...emptyDraft(rules.data), items: [{ name: 'Full service', description: '', quantity: '1', unit: 'FIXED', unitPrice: String(b.amount) }] });
    } else setDraft(emptyDraft(rules.data));
    setNote(b?.note ?? '');
  }, [bidKey, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isPending) return <Skeleton className="h-48 max-w-3xl rounded-xl" />;
  if (isError || !l) return <ErrorState message="We couldn't find this request. It may not be meant for you." onRetry={() => void refetch()} />;
  const b = l.myBid;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const problem = checkDraft(draft, rules.data);
    if (problem) return setError(problem);
    setError(null);
    place.mutate({ ...toPayload(draft), note: note.trim() || null }, { onSuccess: flash, onError: (er) => setError(apiMessage(er, 'Could not save your quotation.')) });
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

      {!l.kycApproved && <VerificationNotice className="mt-6" />}

      <section className="mt-6 rounded-xl border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Your quotation</h2>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Clock className="size-4" />{l.canBid ? `${timeLeft(l.biddingEndsAt)} (closes ${fmtDateTime(l.biddingEndsAt)})` : 'Bidding is closed'}</p>
        </div>
        <OthersPanel l={l} />

        {b && b.status !== 'ACTIVE' && b.status !== 'WITHDRAWN' && <p className="mt-4 flex items-center gap-2 text-sm">Your quotation of <strong>{rupees(b.amount)}</strong> <BidStatusChip status={b.status} /></p>}
        {b?.status === 'ACCEPTED' && <p className="mt-3 rounded-md bg-success/10 px-3 py-2 text-sm">You were chosen. <Link to="/vendor/bookings" className="font-medium text-primary hover:underline">Open your bookings</Link> to see the first payment, or <Link to="/vendor/messages" className="font-medium text-primary hover:underline">your messages</Link> to confirm details.</p>}

        {l.canBid ? (
          <form onSubmit={submit} noValidate className="mt-5 space-y-6">
            {b?.status === 'ACTIVE' && <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">You have already sent this. Change anything below and update it: the customer is told, and the earlier versions are kept in your history.</p>}
            {draft ? <QuoteBuilder draft={draft} onChange={setDraft} rules={rules.data} eventDate={l.eventDate} idPrefix="bid" /> : <Skeleton className="h-64 rounded-lg" />}
            <div className="space-y-1.5"><Label htmlFor="b-note">A message to the customer <span className="font-normal text-muted-foreground">(optional)</span></Label><Textarea id="b-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why you are a good fit. No phone numbers or links." /></div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={place.isPending || !draft || !l.kycApproved}>{place.isPending ? 'Saving…' : b && b.status === 'ACTIVE' ? 'Update quotation' : 'Send quotation'}</Button>
              {b?.status === 'ACTIVE' && <Button type="button" variant="ghost" className="text-destructive" onClick={() => setConfirm(true)}>Withdraw</Button>}
              {saved && <span role="status" className="text-sm text-success">Saved</span>}
            </div>
          </form>
        ) : (b?.status === 'ACTIVE' && (
          <div className="mt-4">
            <p className="text-sm text-muted-foreground">Your quotation of <strong className="text-foreground">{rupees(b.amount)}</strong> is with the customer.</p>
            {b.details && <div className="mt-3 rounded-lg border p-4"><QuoteView details={b.details} amount={b.amount} eventDate={l.eventDate} /></div>}
          </div>
        ))}

        {b && b.revisions.length > 1 && (
          <div className="mt-6 border-t pt-4">
            <h3 className="text-sm font-semibold">Price history</h3>
            <ol className="mt-2 space-y-1 text-sm text-muted-foreground">
              {b.revisions.map((r, i) => {
                const prev = b.revisions[i - 1];
                const delta = prev ? r.amount - prev.amount : 0;
                return <li key={i}>{fmtDateTime(r.createdAt)} · {rupees(r.amount)}{i === 0 ? ' (first quotation)' : delta === 0 ? ' (details changed)' : <span className={delta < 0 ? 'text-success' : 'text-warning'}> ({delta < 0 ? '−' : '+'}{rupees(Math.abs(delta))})</span>}</li>;
              })}
            </ol>
          </div>
        )}
      </section>

      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Withdraw your quotation?" description="The customer will no longer see it. You can send a new one while bidding is open." confirmLabel="Withdraw" pending={withdraw.isPending}
        onConfirm={() => withdraw.mutate(undefined, { onSettled: () => setConfirm(false), onError: (e) => setError(apiMessage(e)) })} />
    </div>
  );
}

