import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, ChevronDown, Clock, MapPin, MessageSquare, Scale, Star, TrendingDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { QuoteView } from '@/features/quotes/QuoteView';
import { planAmounts, useQuoteRules } from '@/features/quotes/quotes.api';
import { rupees, VendorAvatar } from '@/features/vendors/vendor-ui';
import { selectClass } from '@/features/vendors/dashboard/vendor-dashboard-ui';
import { cn } from '@/lib/utils';
import { BidStatusChip, fmtDateTime } from './request-ui';
import type { PosterBid, RequestDetail } from './requests.api';

type SortKey = 'price' | 'rating' | 'nearest' | 'recent' | 'reviews';
const SORTS: [SortKey, string][] = [['price', 'Lowest price'], ['rating', 'Best rated'], ['nearest', 'Nearest to the event'], ['reviews', 'Most reviews'], ['recent', 'Recently updated']];

interface Filters { verified: boolean; rated: boolean; nearby: boolean; budget: boolean; valid: boolean }
const NO_FILTERS: Filters = { verified: false, rated: false, nearby: false, budget: false, valid: false };

const rating = (b: PosterBid) => b.vendor.ratingAvg ?? 0;
const reviews = (b: PosterBid) => b.vendor.ratingCount ?? 0;

function compareBy(sort: SortKey) {
  return (a: PosterBid, b: PosterBid): number => {
    switch (sort) {
      case 'rating': return (reviews(b) > 0 ? rating(b) : -1) - (reviews(a) > 0 ? rating(a) : -1) || a.amount - b.amount;
      case 'nearest': return b.nearness.score - a.nearness.score || a.amount - b.amount;
      case 'reviews': return reviews(b) - reviews(a) || a.amount - b.amount;
      case 'recent': return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      default: return a.amount - b.amount;
    }
  };
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn('rounded-full border px-3 py-1 text-sm font-medium', on ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>{children}</button>
  );
}

/** Side by side: the same facts for up to three quotations, so the choice is easy to see. */
function CompareDialog({ r, bids, onClose, onChoose }: { r: RequestDetail; bids: PosterBid[]; onClose: () => void; onChoose: (b: PosterBid) => void }) {
  const advance = useQuoteRules().data?.defaultAdvancePercent ?? 30;
  const lowest = Math.min(...bids.map((b) => b.amount));
  const row = (label: string, cell: (b: PosterBid) => React.ReactNode) => (
    <tr className="align-top">
      <th scope="row" className="w-28 py-2.5 pr-3 text-left text-xs font-medium text-muted-foreground sm:w-36">{label}</th>
      {bids.map((b) => <td key={b.id} className="min-w-40 px-2 py-2.5 text-sm">{cell(b)}</td>)}
    </tr>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader><DialogTitle>Compare quotations</DialogTitle><DialogDescription>For {r.title}. Scroll sideways on a small screen.</DialogDescription></DialogHeader>
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr>
                <th className="w-28 sm:w-36" />
                {bids.map((b) => (
                  <th key={b.id} scope="col" className="min-w-40 border-b px-2 pb-3 text-left align-bottom">
                    <span className="block font-semibold">{b.vendor.businessName}</span>
                    <span className="block font-heading text-xl font-semibold">{rupees(b.amount)}</span>
                    {b.amount === lowest && bids.length > 1 && <span className="rounded-full bg-success/12 px-2 py-0.5 text-xs font-medium text-success">Lowest</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y [&_tr]:border-b">
              {row('Rating', (b) => reviews(b) ? <span className="inline-flex items-center gap-1"><Star className="size-3.5 fill-warning text-warning" /><strong>{rating(b).toFixed(1)}</strong> ({reviews(b)})</span> : <span className="text-muted-foreground">No reviews yet</span>)}
              {row('Distance', (b) => b.nearness.label)}
              {row('Verified', (b) => b.vendor.verified ? 'Yes' : 'Not yet')}
              {row('What you get', (b) => b.details ? <ul className="space-y-0.5">{b.details.items.map((i, n) => <li key={n}>{i.quantity > 1 ? `${i.quantity} × ` : ''}{i.name}</li>)}</ul> : <span className="text-muted-foreground">Price only</span>)}
              {row('Included', (b) => b.details?.inclusions.length ? <ul className="list-disc space-y-0.5 pl-4">{b.details.inclusions.map((x, n) => <li key={n}>{x}</li>)}</ul> : '—')}
              {row('Not included', (b) => b.details?.exclusions.length ? <ul className="list-disc space-y-0.5 pl-4">{b.details.exclusions.map((x, n) => <li key={n}>{x}</li>)}</ul> : '—')}
              {row('Discount', (b) => b.details && b.details.discount > 0 ? rupees(b.details.discount) : '—')}
              {row('Payments', (b) => b.details ? <ul className="space-y-0.5">{b.details.schedule.map((s, n) => <li key={n}>{s.label}: {s.percent}% ({rupees(planAmounts(b.amount, b.details!.schedule.map((x) => x.percent))[n] ?? 0)})</li>)}</ul> : `${advance}% now, the rest later (platform plan)`)}
              {row('Valid until', (b) => b.details?.validUntil ? <span className={b.expired ? 'text-destructive' : undefined}>{b.expired ? 'Expired ' : ''}{fmtDateTime(b.details.validUntil)}</span> : 'No limit')}
              {row('Revised', (b) => b.revisions > 0 ? `${b.revisions} time${b.revisions === 1 ? '' : 's'}` : 'No')}
              <tr>
                <th />
                {bids.map((b) => <td key={b.id} className="px-2 pt-3">{r.status === 'OPEN' && b.status === 'ACTIVE' && <Button size="sm" disabled={b.expired} onClick={() => onChoose(b)}>Choose this one</Button>}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Choosing a quotation: show exactly what will be agreed, and what is paid when. */
export function FinalizeDialog({ r, bid, pending, error, onClose, onConfirm }: { r: RequestDetail; bid: PosterBid; pending: boolean; error: string | null; onClose: () => void; onConfirm: () => void }) {
  const rules = useQuoteRules();
  const advance = rules.data?.defaultAdvancePercent ?? 30;
  const schedule = bid.details?.schedule;
  const first = schedule?.length ? planAmounts(bid.amount, schedule.map((s) => s.percent))[0]! : Math.round((bid.amount * advance) / 100);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Choose {bid.vendor.businessName}?</DialogTitle>
          <DialogDescription>You are accepting this quotation for {rupees(bid.amount)}. The other quotations are declined, and a booking opens that you confirm by paying the first part.</DialogDescription>
        </DialogHeader>
        {bid.details
          ? <div className="rounded-lg border p-3"><QuoteView details={bid.details} amount={bid.amount} eventDate={r.eventDate} /></div>
          : <p className="text-sm text-muted-foreground">This quotation is a single price. You pay in the platform's usual stages: {advance}% now and the rest shortly before the event.</p>}
        <p className="rounded-md bg-muted px-3 py-2 text-sm">First payment: <strong>{rupees(first)}</strong>, due when you confirm. What you pay is held by Event Karwalo until the work is done. If you cancel later, how much you get back depends on how close the event is.</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Back</Button><Button disabled={pending} onClick={onConfirm}>{pending ? 'Confirming…' : 'Accept and continue'}</Button></div>
      </DialogContent>
    </Dialog>
  );
}

/** All quotations on a request, with ways to narrow and order them, details for each, and a side-by-side view to choose between them. */
export function QuotesPanel({ r, onChoose, onMessage, messaging }: { r: RequestDetail; onChoose: (b: PosterBid) => void; onMessage: (slug: string) => void; messaging: boolean }) {
  const open = r.status === 'OPEN';
  const all = r.bids.filter((b) => b.status !== 'REJECTED' || r.status === 'AWARDED');
  const [sort, setSort] = useState<SortKey>('price');
  const [f, setF] = useState<Filters>(NO_FILTERS);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);

  const shown = useMemo(() => all
    .filter((b) => (!f.verified || b.vendor.verified) && (!f.rated || (reviews(b) > 0 && rating(b) >= 4)) && (!f.nearby || b.nearness.score >= 2)
      && (!f.budget || r.budgetMax == null || b.amount <= r.budgetMax) && (!f.valid || !b.expired))
    .sort(compareBy(sort)), [all, f, sort, r.budgetMax]);
  const lowest = all.length ? Math.min(...all.filter((b) => b.status === 'ACTIVE').map((b) => b.amount), Infinity) : Infinity;
  const anyFilter = Object.values(f).some(Boolean);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 3 ? [...p, id] : p));
  const chosen = all.filter((b) => picked.includes(b.id));

  if (all.length === 0) return null;
  return (
    <div>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <label htmlFor="q-sort" className="text-xs font-medium text-muted-foreground">Sort by</label>
          <select id="q-sort" className={cn(selectClass, 'w-52')} value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter quotations">
          <Chip on={f.verified} onClick={() => setF({ ...f, verified: !f.verified })}>Verified</Chip>
          <Chip on={f.rated} onClick={() => setF({ ...f, rated: !f.rated })}>Rated 4+</Chip>
          <Chip on={f.nearby} onClick={() => setF({ ...f, nearby: !f.nearby })}>Nearby</Chip>
          {r.budgetMax != null && <Chip on={f.budget} onClick={() => setF({ ...f, budget: !f.budget })}>Within budget</Chip>}
          <Chip on={f.valid} onClick={() => setF({ ...f, valid: !f.valid })}>Still valid</Chip>
          {anyFilter && <button type="button" className="px-2 text-sm text-muted-foreground underline" onClick={() => setF(NO_FILTERS)}>Clear</button>}
        </div>
      </div>
      <p className="mt-3 text-sm text-muted-foreground" role="status">Showing {shown.length} of {all.length} quotation{all.length === 1 ? '' : 's'}.</p>

      {picked.length > 0 && (
        <div className="sticky top-2 z-10 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-4 py-2.5 shadow-md">
          <span className="text-sm">{picked.length} selected to compare{picked.length === 1 ? '. Pick one more.' : ''}</span>
          <span className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => setPicked([])}>Clear</Button><Button size="sm" disabled={picked.length < 2} onClick={() => setComparing(true)}><Scale /> Compare</Button></span>
        </div>
      )}

      {shown.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No quotation matches these filters. <button type="button" className="text-primary underline" onClick={() => setF(NO_FILTERS)}>Clear them</button></p>
      ) : (
        <ul className="mt-4 space-y-3">
          {shown.map((b) => {
            const first = b.history[0];
            const dropped = first && first.amount > b.amount ? first.amount - b.amount : 0;
            const isOpen = expanded === b.id;
            const over = r.budgetMax != null && b.amount > r.budgetMax;
            return (
              <li key={b.id} className={cn('rounded-xl border bg-card p-4 shadow-sm', b.expired && 'opacity-75')}>
                <div className="flex flex-wrap items-start gap-4">
                  <VendorAvatar name={b.vendor.businessName} logoUrl={b.vendor.logoUrl} className="size-11 text-base" />
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      <Link to={`/vendors/${b.vendor.slug}`} className="hover:text-primary">{b.vendor.businessName}</Link>
                      {b.vendor.verified && <BadgeCheck className="size-4 text-success" aria-label="Verified" />}
                      {open && b.status === 'ACTIVE' && b.amount === lowest && all.length > 1 && <span className="rounded-full bg-success/12 px-2 py-0.5 text-xs font-medium text-success">Lowest</span>}
                      {r.status === 'AWARDED' && <BidStatusChip status={b.status} />}
                      {b.expired && <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">Expired</span>}
                    </p>
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      {reviews(b) ? <span className="inline-flex items-center gap-1"><Star className="size-3.5 fill-warning text-warning" /><strong className="text-foreground">{rating(b).toFixed(1)}</strong> ({reviews(b)} review{reviews(b) === 1 ? '' : 's'})</span> : <span>No reviews yet</span>}
                      <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{b.nearness.label}{b.vendor.city ? ` · ${b.vendor.city}` : ''}</span>
                      <Link to={`/vendors/${b.vendor.slug}`} className="font-medium text-primary hover:underline">View profile</Link>
                    </p>
                    {b.details && <p className="mt-2 text-sm text-muted-foreground">{b.details.items.slice(0, 3).map((i) => i.name).join(' · ')}{b.details.items.length > 3 && ` · +${b.details.items.length - 3} more`}</p>}
                    {b.note && <p className="mt-1.5 text-sm text-muted-foreground">{b.note}</p>}
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                      <span>Updated {fmtDateTime(b.updatedAt)}</span>
                      {b.revisions > 0 && <span>revised {b.revisions} time{b.revisions === 1 ? '' : 's'}</span>}
                      {dropped > 0 && <span className="inline-flex items-center gap-1 text-success"><TrendingDown className="size-3.5" />{rupees(dropped)} lower than their first quotation</span>}
                      {b.details?.validUntil && !b.expired && <span className="inline-flex items-center gap-1"><Clock className="size-3.5" />valid until {fmtDateTime(b.details.validUntil)}</span>}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-heading text-2xl font-semibold">{rupees(b.amount)}</p>
                    {dropped > 0 && first && <p className="text-xs text-muted-foreground line-through">{rupees(first.amount)}</p>}
                    {r.budgetMax != null && <p className={cn('text-xs', over ? 'text-warning' : 'text-success')}>{over ? 'Over your budget' : 'Within your budget'}</p>}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {b.status === 'ACTIVE' && (
                    <label className="mr-auto inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                      <input type="checkbox" className="size-4 accent-[var(--ek-primary)]" checked={picked.includes(b.id)} disabled={!picked.includes(b.id) && picked.length >= 3} onChange={() => toggle(b.id)} />Compare
                    </label>
                  )}
                  <Button size="sm" variant="ghost" aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? null : b.id)}>{isOpen ? 'Hide' : 'See'} the full quotation <ChevronDown className={cn('transition-transform', isOpen && 'rotate-180')} /></Button>
                  <Button size="sm" variant="outline" disabled={messaging} onClick={() => onMessage(b.vendor.slug)}><MessageSquare /> Message</Button>
                  {open && b.status === 'ACTIVE' && <Button size="sm" disabled={b.expired} title={b.expired ? 'This quotation has expired. Ask the vendor to refresh it.' : undefined} onClick={() => onChoose(b)}>Accept</Button>}
                </div>

                {isOpen && (
                  <div className="mt-3 space-y-4 border-t pt-4">
                    {b.details ? <QuoteView details={b.details} amount={b.amount} eventDate={r.eventDate} /> : <p className="text-sm text-muted-foreground">This vendor sent a single price without a breakdown. You can ask them what it includes by sending a message.</p>}
                    {b.history.length > 1 && (
                      <div><h4 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Price history</h4>
                        <ol className="space-y-0.5 text-sm text-muted-foreground">{b.history.map((h, i) => <li key={i}>{fmtDateTime(h.at)} · {rupees(h.amount)}{i === 0 && ' (first)'}</li>)}</ol></div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {comparing && chosen.length >= 2 && <CompareDialog r={r} bids={chosen} onClose={() => setComparing(false)} onChoose={(b) => { setComparing(false); onChoose(b); }} />}
    </div>
  );
}
