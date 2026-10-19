import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BadgeCheck, CalendarDays, Clock, MapPin, MessageSquare, Pencil, Plus, Star, Users } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useStartConversation } from '@/features/chat/chat.api';
import { selectClass } from '@/features/vendors/dashboard/vendor-dashboard-ui';
import { apiMessage, rupees, VendorAvatar } from '@/features/vendors/vendor-ui';
import { useServiceCategories } from '@/features/vendors/vendors.api';
import { useCoverage, useEditRequest } from '@/features/vendors/extras.api';
import { cn } from '@/lib/utils';
import { ApiError } from '@/api/client';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { budgetText, fmtDate, fmtDateTime, RequestStatusChip, timeLeft, BidStatusChip } from './request-ui';
import { useAcceptBid, useCloseRequest, useCreateRequest, useMyRequests, useRequest } from './requests.api';

function Page({ children }: { children: React.ReactNode }) { return <div className="max-w-4xl">{children}</div>; }

// ------------------------------------------------------------------ list

const FILTERS = [['OPEN', 'Open'], ['AWARDED', 'Awarded'], ['ENDED', 'Closed'], ['ALL', 'All']] as const;

export function MyRequestsPage() {
  const { data, isPending, isError, refetch } = useMyRequests();
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('OPEN');
  const shown = (data ?? []).filter((r) => filter === 'ALL' || (filter === 'ENDED' ? r.status === 'CLOSED' || r.status === 'EXPIRED' : r.status === filter));
  const count = (f: (typeof FILTERS)[number][0]) => (data ?? []).filter((r) => f === 'ALL' || (f === 'ENDED' ? r.status === 'CLOSED' || r.status === 'EXPIRED' : r.status === f)).length;
  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl font-semibold">My requests</h1>
          <p className="mt-1 text-sm text-muted-foreground">Tell vendors what you need. Matching vendors near you send their price, and you choose.</p>
        </div>
        <Button render={<Link to="/requests/new" />} nativeButton={false}><Plus /> New request</Button>
      </div>
      {data && data.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-1.5" role="tablist" aria-label="Request status">
          {FILTERS.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
              className={cn('rounded-full border px-3 py-1 text-sm font-medium', filter === k ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>{label} ({count(k)})</button>
          ))}
        </div>
      )}
      <div className="mt-6">
        {isPending && <div className="space-y-3">{[0, 1].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>}
        {isError && <ErrorState message="We couldn't load your requests." onRetry={() => void refetch()} />}
        {data && data.length > 0 && shown.length === 0 && <EmptyState art="search" title="Nothing here">You have no {filter === 'ALL' ? '' : FILTERS.find(([k]) => k === filter)![1].toLowerCase() + ' '}requests.</EmptyState>}
        {data && (data.length === 0
          ? <EmptyState art="requests" title="No requests yet" action={<Button render={<Link to="/requests/new" />} nativeButton={false}>Post your first request</Button>}>Post what you need, such as a DJ for a fest or a caterer for 200 guests, and let vendors come to you.</EmptyState>
          : (
            <ul className="space-y-3">
              {shown.map((r) => (
                <li key={r.id}>
                  <Link to={`/requests/${r.id}`} className="block rounded-xl border bg-card p-4 shadow-sm transition-shadow hover:shadow-md">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">{r.title}</p>
                      <RequestStatusChip status={r.status} />
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{r.category.name} · {fmtDate(r.eventDate)} · {r.city ?? r.pinCode}</p>
                    <p className="mt-2 text-sm">
                      <strong>{r.bidCount}</strong> bid{r.bidCount === 1 ? '' : 's'}{r.lowestBid != null && <> · lowest {rupees(r.lowestBid)}</>}
                      {r.status === 'OPEN' && <span className="text-muted-foreground"> · {timeLeft(r.biddingEndsAt)}</span>}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          ))}
      </div>
    </Page>
  );
}

// ------------------------------------------------------------------ create

const toLocalInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export function NewRequestPage() {
  const cats = useServiceCategories();
  const create = useCreateRequest();
  const navigate = useNavigate();
  const [f, setF] = useState(() => ({
    categoryId: '', title: '', details: '', eventDate: '', pinCode: '', city: '', guestCount: '', budgetMin: '', budgetMax: '',
    biddingEndsAt: toLocalInput(new Date(Date.now() + 3 * 86_400_000)),
  }));
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const num = (s: string) => (s.trim() === '' ? null : Number(s));
  const coverage = useCoverage(f.categoryId, f.pinCode, f.eventDate);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.categoryId) return setError('Pick the service you need.');
    if (f.title.trim().length < 5) return setError('Give your request a short title.');
    if (!f.eventDate) return setError('Choose the event date.');
    if (!/^\d{6}$/.test(f.pinCode)) return setError('Enter the 6-digit pin code of the event.');
    setError(null);
    create.mutate({
      categoryId: f.categoryId, title: f.title.trim(), details: f.details.trim() || null,
      // The event runs "that day": keep it at midday local time so time zones never shift the date.
      eventDate: new Date(`${f.eventDate}T12:00`).toISOString(), pinCode: f.pinCode, city: f.city.trim() || null,
      guestCount: num(f.guestCount), budgetMin: num(f.budgetMin), budgetMax: num(f.budgetMax), biddingEndsAt: new Date(f.biddingEndsAt).toISOString(),
    }, { onSuccess: (r) => navigate(`/requests/${r.id}`), onError: (er) => setError(apiMessage(er, 'Could not post your request.')) });
  };

  return (
    <Page>
      <Link to="/requests" className="text-xs text-muted-foreground hover:text-foreground">← My requests</Link>
      <h1 className="mt-1 font-heading text-3xl font-semibold">Post a request</h1>
      <p className="mt-1 text-sm text-muted-foreground">Only vendors who offer this service in your area will see it. They cannot see your contact details.</p>
      <form onSubmit={submit} noValidate className="mt-8 space-y-6 rounded-xl border bg-card p-6 shadow-sm">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="r-cat">Service needed</Label>
            <select id="r-cat" className={selectClass} value={f.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
              <option value="">Choose…</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></div>
          <div className="space-y-1.5"><Label htmlFor="r-title">Title</Label><Input id="r-title" maxLength={100} value={f.title} placeholder="e.g. DJ for college fest night" onChange={(e) => set('title', e.target.value)} /></div>
        </div>
        <div className="space-y-1.5"><Label htmlFor="r-details">Details</Label><Textarea id="r-details" rows={4} maxLength={2000} value={f.details} placeholder="What is the event, how long, and anything vendors should know." onChange={(e) => set('details', e.target.value)} /></div>
        <div className="grid gap-5 sm:grid-cols-3">
          <div className="space-y-1.5"><Label htmlFor="r-date">Event date</Label><Input id="r-date" type="date" min={new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)} value={f.eventDate} onChange={(e) => set('eventDate', e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="r-pin">Event pin code</Label><Input id="r-pin" inputMode="numeric" maxLength={6} value={f.pinCode} onChange={(e) => set('pinCode', e.target.value.replace(/\D/g, ''))} /></div>
          <div className="space-y-1.5"><Label htmlFor="r-city">City</Label><Input id="r-city" maxLength={60} value={f.city} onChange={(e) => set('city', e.target.value)} /></div>
        </div>
        {coverage.data && (
          <p role="status" className={`rounded-md px-3 py-2 text-sm ${coverage.data.vendors === 0 ? 'bg-warning/10' : 'bg-success/10'}`}>
            {coverage.data.vendors === 0
              ? 'No vendors for this service are listed in that area yet. You can still post, and we will show it to vendors who join, but you may wait longer.'
              : coverage.data.availableOnDate == null
                ? `${coverage.data.vendors} vendor${coverage.data.vendors === 1 ? '' : 's'} serve this area and will see your request.`
                : `${coverage.data.vendors} vendor${coverage.data.vendors === 1 ? '' : 's'} serve this area. ${coverage.data.availableOnDate} ${coverage.data.availableOnDate === 1 ? 'is' : 'are'} free on your date and will see your request.`}
          </p>
        )}
        <div className="grid gap-5 sm:grid-cols-3">
          <div className="space-y-1.5"><Label htmlFor="r-guests">Guests <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id="r-guests" type="number" min={1} value={f.guestCount} onChange={(e) => set('guestCount', e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="r-bmin">Budget from (₹)</Label><Input id="r-bmin" type="number" min={0} value={f.budgetMin} onChange={(e) => set('budgetMin', e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="r-bmax">Budget up to (₹)</Label><Input id="r-bmax" type="number" min={0} value={f.budgetMax} onChange={(e) => set('budgetMax', e.target.value)} /></div>
        </div>
        <div className="space-y-1.5 sm:max-w-xs"><Label htmlFor="r-ends">Bidding closes</Label><Input id="r-ends" type="datetime-local" value={f.biddingEndsAt} onChange={(e) => set('biddingEndsAt', e.target.value)} />
          <p className="text-xs text-muted-foreground">Vendors can bid and change their price until then. Between 1 hour and 30 days, and before the event.</p></div>
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">After bidding closes you have 3 days to choose a bid. Requests that get bids and are then ignored can pause your right to post new ones. Do not put phone numbers or links here: chat and payment stay on Event Karwalo.</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Posting…' : 'Post request'}</Button>
      </form>
    </Page>
  );
}

// ------------------------------------------------------------------ one request

export function RequestDetailPage() {
  const { id = '' } = useParams();
  const { data: r, isPending, isError, error: queryError, refetch } = useRequest(id);
  const accept = useAcceptBid(id);
  const close = useCloseRequest(id);
  const start = useStartConversation();
  const navigate = useNavigate();
  const [choosing, setChoosing] = useState<{ id: string; name: string; amount: number } | null>(null);
  const [closing, setClosing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isPending) return <Page><Skeleton className="h-48 rounded-xl" /></Page>;
  if (queryError instanceof ApiError && queryError.status === 404) {
    return <Page><EmptyState title="We couldn't find that request" action={<Button render={<Link to="/requests" />} nativeButton={false}>My requests</Button>}>It may belong to someone else, or the link is old.</EmptyState></Page>;
  }
  if (isError || !r) return <Page><ErrorState message="We couldn't load this request." onRetry={() => void refetch()} /></Page>;
  const open = r.status === 'OPEN';
  const bids = r.bids.filter((b) => b.status !== 'REJECTED' || r.status === 'AWARDED');
  const message = (slug: string) => start.mutate({ vendorSlug: slug }, { onSuccess: (c) => navigate(`/messages/${c.id}`), onError: (e) => setError(apiMessage(e)) });

  return (
    <Page>
      <Link to="/requests" className="text-xs text-muted-foreground hover:text-foreground">← My requests</Link>
      <div className="mt-1 flex flex-wrap items-center gap-3"><h1 className="font-heading text-3xl font-semibold">{r.title}</h1><RequestStatusChip status={r.status} /></div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
        <li className="flex items-center gap-1.5"><CalendarDays className="size-4" />{fmtDate(r.eventDate)}</li>
        <li className="flex items-center gap-1.5"><MapPin className="size-4" />{[r.city, r.pinCode].filter(Boolean).join(' · ')}</li>
        {r.guestCount != null && <li className="flex items-center gap-1.5"><Users className="size-4" />{r.guestCount} guests</li>}
        <li>{r.category.name} · Budget {budgetText(r.budgetMin, r.budgetMax)}</li>
      </ul>
      {r.details && <p className="mt-4 max-w-prose whitespace-pre-line text-sm">{r.details}</p>}
      {r.editedAt && <p className="mt-2 text-xs text-muted-foreground">Edited {fmtDateTime(r.editedAt)}. Vendors who bid were told.</p>}
      {open && r.matchedVendors != null && <p className="mt-3 text-sm text-muted-foreground">{r.matchedVendors === 0 ? 'No matching vendors yet. We will show it to vendors who join your area.' : `Shown to ${r.matchedVendors} matching vendor${r.matchedVendors === 1 ? '' : 's'}.`}</p>}
      {open && (
        <p className="mt-4 flex items-center gap-2 rounded-lg border bg-muted/40 px-4 py-3 text-sm"><Clock className="size-4 text-primary" />
          {new Date(r.biddingEndsAt) > new Date() ? <>Bidding closes {fmtDateTime(r.biddingEndsAt)} ({timeLeft(r.biddingEndsAt)}). You can choose a bid at any time.</> : <>Bidding has closed. Please choose a bid within 3 days of {fmtDateTime(r.biddingEndsAt)}, or the request expires.</>}
        </p>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}

      <h2 className="mt-10 font-heading text-2xl font-semibold">Bids ({bids.length})</h2>
      {bids.length === 0
        ? <p className="mt-3 text-sm text-muted-foreground">{r.matchedVendors === 0 ? 'No bids yet, and no vendor for this service covers your area at the moment. You can close this request, or leave it open in case one joins.' : 'No bids yet. Matching vendors have been shown your request and will bid soon.'}</p>
        : (
          <ul className="mt-4 space-y-3">
            {bids.map((b, i) => (
              <li key={b.id} className="rounded-xl border bg-card p-4 shadow-sm">
                <div className="flex flex-wrap items-start gap-4">
                  <VendorAvatar name={b.vendor.businessName} logoUrl={b.vendor.logoUrl} className="size-11 text-base" />
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      <Link to={`/vendors/${b.vendor.slug}`} className="hover:text-primary">{b.vendor.businessName}</Link>
                      {b.vendor.verified && <BadgeCheck className="size-4 text-success" aria-label="Verified" />}
                      {i === 0 && open && bids.length > 1 && <span className="rounded-full bg-success/12 px-2 py-0.5 text-xs font-medium text-success">Lowest</span>}
                      {r.status === 'AWARDED' && <BidStatusChip status={b.status} />}
                    </p>
                    <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                      {b.vendor.city && <span>{b.vendor.city}</span>}
                      {b.vendor.ratingAvg != null && b.vendor.ratingCount ? <span className="inline-flex items-center gap-1"><Star className="size-3.5 fill-warning text-warning" /><strong className="text-foreground">{b.vendor.ratingAvg.toFixed(1)}</strong> ({b.vendor.ratingCount} review{b.vendor.ratingCount === 1 ? '' : 's'})</span> : <span>No reviews yet</span>}
                      <Link to={`/vendors/${b.vendor.slug}`} className="font-medium text-primary hover:underline">View profile</Link>
                    </p>
                    {b.note && <p className="mt-2 text-sm text-muted-foreground">{b.note}</p>}
                    <p className="mt-1 text-xs text-muted-foreground">Updated {fmtDateTime(b.updatedAt)}{b.revisions > 0 && ` · revised ${b.revisions} time${b.revisions === 1 ? '' : 's'}`}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-heading text-2xl font-semibold">{rupees(b.amount)}</p>
                    <div className="mt-2 flex flex-wrap justify-end gap-2">
                      <Button size="sm" variant="outline" disabled={start.isPending} onClick={() => message(b.vendor.slug)}><MessageSquare /> Message</Button>
                      {open && b.status === 'ACTIVE' && <Button size="sm" onClick={() => setChoosing({ id: b.id, name: b.vendor.businessName, amount: b.amount })}>Accept</Button>}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

      {open && <div className="mt-10 flex flex-wrap gap-2 border-t pt-5"><Button variant="outline" onClick={() => setEditing(true)}><Pencil />Edit or give vendors more time</Button><Button variant="ghost" className="text-destructive" onClick={() => setClosing(true)}>Close this request</Button></div>}
      {editing && <EditRequestDialog r={r} onClose={() => setEditing(false)} />}

      <ConfirmDialog open={choosing !== null} onOpenChange={(o) => !o && setChoosing(null)} title={`Accept ${choosing?.name ?? ''}?`}
        description={`You are choosing their bid of ${choosing ? rupees(choosing.amount) : ''}. The other bids are declined, and a chat with this vendor opens so you can confirm the details.`} confirmLabel="Accept bid" pending={accept.isPending}
        onConfirm={() => choosing && accept.mutate(choosing.id, { onSuccess: (res) => navigate(`/messages/${res.conversationId}`), onError: (e) => { setError(apiMessage(e)); setChoosing(null); } })} />
      <ConfirmDialog open={closing} onOpenChange={setClosing} title="Close this request?" description="Vendors can no longer bid and existing bids are declined." confirmLabel="Close request" pending={close.isPending}
        onConfirm={() => close.mutate(undefined, { onSuccess: () => setClosing(false), onError: (e) => { setError(apiMessage(e)); setClosing(false); } })} />
    </Page>
  );
}

// ------------------------------------------------------------------ edit

/** Change the wording or budget, or give vendors more time. The deadline only ever moves later, so nobody is cut short. */
function EditRequestDialog({ r, onClose }: { r: NonNullable<ReturnType<typeof useRequest>['data']>; onClose: () => void }) {
  const edit = useEditRequest();
  const [f, setF] = useState({
    title: r.title, details: r.details ?? '', guestCount: r.guestCount?.toString() ?? '', budgetMin: r.budgetMin?.toString() ?? '', budgetMax: r.budgetMax?.toString() ?? '',
    biddingEndsAt: toLocalInput(new Date(r.biddingEndsAt)),
  });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const num = (x: string) => (x.trim() === '' ? null : Number(x));
  const maxEnd = toLocalInput(new Date(Math.min(new Date(r.eventDate).getTime(), Date.now() + 30 * 86_400_000)));

  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setError(null);
    const data: Parameters<typeof edit.mutate>[0]['data'] = {};
    if (f.title.trim() !== r.title) data.title = f.title.trim();
    if ((f.details.trim() || null) !== r.details) data.details = f.details.trim() || null;
    if (num(f.guestCount) !== r.guestCount) data.guestCount = num(f.guestCount);
    if (num(f.budgetMin) !== r.budgetMin) data.budgetMin = num(f.budgetMin);
    if (num(f.budgetMax) !== r.budgetMax) data.budgetMax = num(f.budgetMax);
    if (new Date(f.biddingEndsAt).getTime() !== new Date(toLocalInput(new Date(r.biddingEndsAt))).getTime()) data.biddingEndsAt = new Date(f.biddingEndsAt).toISOString();
    if (Object.keys(data).length === 0) return onClose();
    edit.mutate({ id: r.id, data }, { onSuccess: onClose, onError: (er) => setError(apiMessage(er, 'Could not save your changes.')) });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form className="space-y-4" onSubmit={submit}>
          <DialogHeader><DialogTitle>Edit your request</DialogTitle><DialogDescription>The date, place and service cannot change. Post a new request for that. Vendors who already bid are told, because their price may no longer fit.</DialogDescription></DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="e-title">Title</Label><Input id="e-title" maxLength={100} value={f.title} onChange={(e) => set('title', e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="e-details">Details</Label><Textarea id="e-details" rows={4} maxLength={2000} value={f.details} onChange={(e) => set('details', e.target.value)} /></div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5"><Label htmlFor="e-guests">Guests</Label><Input id="e-guests" type="number" min={1} value={f.guestCount} onChange={(e) => set('guestCount', e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="e-bmin">Budget from (₹)</Label><Input id="e-bmin" type="number" min={0} value={f.budgetMin} onChange={(e) => set('budgetMin', e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="e-bmax">Budget up to (₹)</Label><Input id="e-bmax" type="number" min={0} value={f.budgetMax} onChange={(e) => set('budgetMax', e.target.value)} /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="e-ends">Bidding closes</Label><Input id="e-ends" type="datetime-local" min={toLocalInput(new Date(r.biddingEndsAt))} max={maxEnd} value={f.biddingEndsAt} onChange={(e) => set('biddingEndsAt', e.target.value)} />
            <p className="text-xs text-muted-foreground">You can only move this later, up to the event or 30 days from now.</p></div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={edit.isPending}>{edit.isPending ? 'Saving…' : 'Save changes'}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
