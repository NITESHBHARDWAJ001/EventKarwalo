import { Link } from 'react-router-dom';
import { ArrowRight, CalendarCheck, FileText, Heart, MessageSquare, Plus, Search, Sparkles, Star } from 'lucide-react';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Panel, StatTile, WelcomeBanner } from '@/components/dashboard';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session.store';
import { BookingCard } from '@/features/bookings/BookingCard';
import { useBookings, type Booking } from '@/features/bookings/bookings.api';
import { useConversations } from '@/features/chat/chat.api';
import { fmtDate, RequestStatusChip, timeLeft } from '@/features/requests/request-ui';
import { useMyRequests, type RequestListItem } from '@/features/requests/requests.api';
import { useSavedVendors } from '@/features/vendors/extras.api';
import { rupees, VendorAvatar } from '@/features/vendors/vendor-ui';

interface Todo { key: string; tone: 'now' | 'soon'; text: string; to: string; cta: string }

/** What needs this person's decision, most urgent first. Each item is one click from the page that handles it. */
function buildTodos(requests: RequestListItem[], bookings: Booking[], unreadChats: number): Todo[] {
  const todos: Todo[] = [];
  const now = Date.now();
  for (const b of bookings) {
    if (b.status === 'AWAITING_PAYMENT') todos.push({ key: `pay-${b.id}`, tone: 'now', text: `Pay ${rupees(b.amount)} to confirm "${b.title}" with ${b.vendor.name}`, to: `/bookings/${b.id}`, cta: 'Pay now' });
    else if (b.status === 'OFFERED') todos.push({ key: `offer-${b.id}`, tone: 'now', text: `${b.vendor.name} sent you an offer: "${b.title}" for ${rupees(b.amount)}`, to: `/bookings/${b.id}`, cta: 'Review offer' });
    else if (b.status === 'PAID' && new Date(b.eventDate).getTime() <= now) todos.push({ key: `done-${b.id}`, tone: 'now', text: `Was "${b.title}" done well? Confirm it so ${b.vendor.name} is paid`, to: `/bookings/${b.id}`, cta: 'Confirm' });
    else if (b.canReview) todos.push({ key: `rev-${b.id}`, tone: 'soon', text: `How was ${b.vendor.name}? Leave a review for "${b.title}"`, to: `/bookings/${b.id}`, cta: 'Review' });
  }
  for (const r of requests) {
    if (r.status !== 'OPEN' || r.bidCount === 0) continue;
    const closed = new Date(r.biddingEndsAt).getTime() <= now;
    todos.push({
      key: `bids-${r.id}`, tone: closed ? 'now' : 'soon',
      text: closed ? `Bidding on "${r.title}" has ended. Choose a quote within 3 days` : `${r.bidCount} quote${r.bidCount === 1 ? '' : 's'} on "${r.title}", lowest ${rupees(r.lowestBid ?? 0)}`,
      to: `/requests/${r.id}`, cta: 'Compare',
    });
  }
  if (unreadChats > 0) todos.push({ key: 'chats', tone: 'soon', text: `${unreadChats} unread conversation${unreadChats === 1 ? '' : 's'}`, to: '/messages', cta: 'Open messages' });
  return todos.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === 'now' ? -1 : 1));
}

const GETTING_STARTED = [
  { icon: FileText, tone: 'from-primary to-ek-pink', title: 'Post a request', text: 'Say what you need and when. Vendors near you send their prices.', to: '/requests/new', cta: 'Post a request' },
  { icon: Search, tone: 'from-ek-violet to-ek-sky', title: 'Or browse vendors', text: 'Look at profiles, photos, reviews and rates, then message the ones you like.', to: '/vendors', cta: 'Find vendors' },
  { icon: Sparkles, tone: 'from-ek-sun to-primary', title: 'See how it works', text: 'Chat, quotes and payment all stay on Event Karwalo, and your money is held until the job is done.', to: '/vendors/how-it-works', cta: 'Read more' },
];

export function CustomerHomePage() {
  const name = useSession((s) => s.me?.user.name.split(' ')[0]);
  const requests = useMyRequests();
  const bookings = useBookings('customer');
  const chats = useConversations('customer');
  const saved = useSavedVendors();

  const loading = requests.isPending || bookings.isPending;
  const failed = requests.isError || bookings.isError;
  const reqs = requests.data ?? [];
  const books = bookings.data?.bookings ?? [];
  const unreadChats = (chats.data ?? []).filter((c) => c.unread).length;

  const open = reqs.filter((r) => r.status === 'OPEN');
  const quotes = open.reduce((n, r) => n + r.bidCount, 0);
  const upcoming = books.filter((b) => b.status === 'PAID' && new Date(b.eventDate).getTime() > Date.now());
  const active = books.filter((b) => ['OFFERED', 'AWAITING_PAYMENT', 'PAID', 'DISPUTED'].includes(b.status));
  const todos = buildTodos(reqs, books, unreadChats);
  const brandNew = !loading && !failed && reqs.length === 0 && books.length === 0 && (chats.data?.length ?? 0) === 0;

  return (
    <div className="space-y-10">
      <WelcomeBanner eyebrow={`Hello, ${name}`} title="Your events and hiring" actions={<>
        <Button size="lg" render={<Link to="/requests/new" />} nativeButton={false}><Plus />Post a request</Button>
        <Button size="lg" variant="outline" className="border-white/30 bg-white/5 text-white hover:bg-white/10 hover:text-white" render={<Link to="/vendors" />} nativeButton={false}>Find vendors</Button>
      </>}>
        {brandNew ? 'Post what you need, or browse vendors. Chat, quotes and payment stay on Event Karwalo.' : todos.length > 0 ? `${todos.length} thing${todos.length === 1 ? '' : 's'} could use your attention.` : 'You are all caught up.'}
      </WelcomeBanner>

      {failed && <ErrorState message="We couldn't load your dashboard." onRetry={() => { void requests.refetch(); void bookings.refetch(); }} />}

      {brandNew && (
        <section aria-label="Getting started">
          <h2 className="mb-3 font-display text-lg font-bold">Getting started</h2>
          <ul className="grid gap-4 md:grid-cols-3">
            {GETTING_STARTED.map((g) => (
              <li key={g.title} className="flex flex-col rounded-xl border bg-card p-5 shadow-sm">
                <span className={`grid size-11 place-items-center rounded-xl bg-gradient-to-br text-white shadow-sm ${g.tone}`}><g.icon className="size-5" /></span>
                <h3 className="mt-3 font-display font-bold">{g.title}</h3>
                <p className="mt-1 flex-1 text-sm text-muted-foreground">{g.text}</p>
                <Button className="mt-4 self-start" variant="outline" size="sm" render={<Link to={g.to} />} nativeButton={false}>{g.cta}<ArrowRight /></Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!brandNew && (
        <>
          <section aria-label="Needs your attention">
            <h2 className="mb-3 font-display text-lg font-bold">Needs your attention</h2>
            {loading ? <Skeleton className="h-16 rounded-xl" /> : todos.length === 0
              ? <p className="rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground">You are all caught up.</p>
              : (
                <ul className="space-y-2">
                  {todos.slice(0, 6).map((t) => (
                    <li key={t.key}>
                      <Link to={t.to} className={cn('flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm transition-colors', t.tone === 'now' ? 'border-warning/40 bg-warning/10 hover:bg-warning/15' : 'bg-card hover:bg-muted/50')}>
                        <span className="min-w-0">{t.text}</span><span className="flex shrink-0 items-center gap-1 font-medium text-primary">{t.cta}<ArrowRight className="size-4" /></span>
                      </Link>
                    </li>
                  ))}
                  {todos.length > 6 && <li className="px-1 text-xs text-muted-foreground">And {todos.length - 6} more in Requests, Bookings and Messages.</li>}
                </ul>
              )}
          </section>

          <section aria-label="At a glance" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile to="/requests" icon={FileText} tone="coral" label="Open requests" value={open.length} hint={open.length ? 'Waiting for quotes or a choice' : undefined} />
            <StatTile to="/requests" icon={Star} tone="sun" label="Quotes received" value={quotes} hint={quotes ? 'Across your open requests' : 'None yet'} />
            <StatTile to="/bookings" icon={CalendarCheck} tone="mint" label="Upcoming bookings" value={upcoming.length} hint={upcoming[0] ? `Next: ${fmtDate([...upcoming].sort((a, b) => +new Date(a.eventDate) - +new Date(b.eventDate))[0]!.eventDate)}` : undefined} />
            <StatTile to="/messages" icon={MessageSquare} tone="violet" label="Unread messages" value={unreadChats} hint={chats.data ? `${chats.data.length} conversation${chats.data.length === 1 ? '' : 's'}` : undefined} />
          </section>

          <Panel title="Your requests and quotes" to="/requests">
            {requests.isPending ? <Skeleton className="h-28 rounded-xl" /> : open.length === 0
              ? <EmptyState art="requests" title="No open requests" action={<Button render={<Link to="/requests/new" />} nativeButton={false}>Post a request</Button>}>Post what you need and let vendors near you send prices.</EmptyState>
              : (
                <ul className="grid gap-3 md:grid-cols-2">
                  {[...open].sort((a, b) => +new Date(a.biddingEndsAt) - +new Date(b.biddingEndsAt)).slice(0, 4).map((r) => (
                    <li key={r.id}>
                      <Link to={`/requests/${r.id}`} className="block h-full rounded-xl border bg-card p-4 shadow-sm transition-shadow hover:shadow-md">
                        <div className="flex items-start justify-between gap-2"><p className="font-semibold">{r.title}</p><RequestStatusChip status={r.status} /></div>
                        <p className="mt-1 text-xs text-muted-foreground">{r.category.name} · {fmtDate(r.eventDate)} · {r.city ?? r.pinCode}</p>
                        <p className="mt-3 text-sm">
                          {r.bidCount === 0 ? <span className="text-muted-foreground">No quotes yet</span> : <><strong>{r.bidCount}</strong> quote{r.bidCount === 1 ? '' : 's'} · lowest <strong>{rupees(r.lowestBid ?? 0)}</strong></>}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">{timeLeft(r.biddingEndsAt)}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
          </Panel>

          <Panel title="Bookings" to="/bookings">
            {bookings.isPending ? <Skeleton className="h-28 rounded-xl" /> : active.length === 0
              ? <EmptyState art="bookings" title="No active bookings">When you accept a quote or an offer, the booking appears here.</EmptyState>
              : <ul className="grid gap-3 md:grid-cols-2">{active.slice(0, 4).map((b) => <li key={b.id}><BookingCard b={b} payments={bookings.data!.payments} compact /></li>)}</ul>}
          </Panel>

          <div className="grid gap-10 lg:grid-cols-2">
            <Panel title="Recent messages" to="/messages">
              {chats.isPending ? <Skeleton className="h-28 rounded-xl" /> : (chats.data?.length ?? 0) === 0
                ? <EmptyState art="messages" title="No messages yet">Message a vendor from their profile.</EmptyState>
                : (
                  <ul className="divide-y rounded-xl border bg-card shadow-sm">
                    {chats.data!.slice(0, 4).map((c) => (
                      <li key={c.id}>
                        <Link to={`/messages/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
                          <VendorAvatar name={c.with.name} logoUrl={c.with.logoUrl} className="size-9 text-sm" />
                          <span className="min-w-0 flex-1">
                            <span className={cn('block truncate text-sm', c.unread ? 'font-semibold' : 'font-medium')}>{c.with.name}</span>
                            <span className="block truncate text-xs text-muted-foreground">{c.last ? `${c.last.mine ? 'You: ' : ''}${c.last.body}` : 'No messages yet'}</span>
                          </span>
                          {c.unread && <span className="size-2.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
            </Panel>

            <Panel title="Saved vendors" to="/vendors/saved">
              {saved.isPending ? <Skeleton className="h-28 rounded-xl" /> : (saved.data?.length ?? 0) === 0
                ? <EmptyState art="saved" title="Nothing saved yet" action={<Button variant="outline" render={<Link to="/vendors" />} nativeButton={false}>Browse vendors</Button>}><Heart className="mx-auto mb-1 size-4" />Tap the heart on a vendor to keep them here.</EmptyState>
                : (
                  <ul className="divide-y rounded-xl border bg-card shadow-sm">
                    {saved.data!.slice(0, 4).map((v) => (
                      <li key={v.slug}>
                        <Link to={`/vendors/${v.slug}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
                          <VendorAvatar name={v.businessName} logoUrl={v.logoUrl} className="size-9 text-sm" />
                          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{v.businessName}</span><span className="block truncate text-xs text-muted-foreground">{v.categories.map((c) => c.name).join(', ')}{v.city && ` · ${v.city}`}</span></span>
                          {v.ratingAvg != null && <span className="flex shrink-0 items-center gap-1 text-xs"><Star className="size-3.5 fill-warning text-warning" />{v.ratingAvg.toFixed(1)}</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
