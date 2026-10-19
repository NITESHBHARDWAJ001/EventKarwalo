import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Lock, Send } from 'lucide-react';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { BookingCard } from '@/features/bookings/BookingCard';
import { OfferDialog } from '@/features/bookings/OfferDialog';
import { apiMessage, rupees, VendorAvatar } from '@/features/vendors/vendor-ui';
import { STATUS_TEXT } from '@/features/bookings/bookings.api';
import { ReportButton } from '@/features/vendors/vendor-extras-ui';
import { useConversations, useSendMessage, useThread, type ChatSide, type ConversationItem } from './chat.api';

const time = (iso: string) => {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
};

function ThreadList({ items, activeId, base }: { items: ConversationItem[]; activeId?: string; base: string }) {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [q, setQ] = useState('');
  const unread = items.filter((c) => c.unread).length;
  const shown = items.filter((c) => (!unreadOnly || c.unread) && (!q.trim() || c.with.name.toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <>
      <div className="sticky top-0 z-10 space-y-2 border-b bg-card p-3">
        <Input aria-label="Search conversations" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} className="h-8" />
        <div className="flex gap-1.5 text-xs" role="tablist" aria-label="Filter conversations">
          {([[false, `All (${items.length})`], [true, `Unread (${unread})`]] as const).map(([v, label]) => (
            <button key={String(v)} type="button" role="tab" aria-selected={unreadOnly === v} onClick={() => setUnreadOnly(v)}
              className={cn('rounded-full border px-2.5 py-1 font-medium', unreadOnly === v ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>{label}</button>
          ))}
        </div>
      </div>
      {shown.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">{unreadOnly ? 'No unread conversations.' : 'No conversations match.'}</p>}
    <ul className="divide-y">
      {shown.map((c) => (
        <li key={c.id}>
          <Link to={`${base}/${c.id}`} className={cn('flex items-center gap-3 px-4 py-3 hover:bg-muted/60', c.id === activeId && 'bg-primary/5')}>
            <VendorAvatar name={c.with.name} logoUrl={c.with.logoUrl} className="size-10 text-base" />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className={cn('truncate text-sm', c.unread ? 'font-semibold' : 'font-medium')}>{c.with.name}</span>
                <span className="shrink-0 text-[11px] text-muted-foreground">{time(c.lastMessageAt)}</span>
              </span>
              <span className={cn('block truncate text-xs', c.unread ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                {c.last ? `${c.last.mine ? 'You: ' : ''}${c.last.body}` : 'No messages yet'}
              </span>
            </span>
            {c.unread && <span className="size-2.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
          </Link>
        </li>
      ))}
    </ul>
    </>
  );
}

function Composer({ id, disabled }: { id: string; disabled: boolean }) {
  const send = useSendMessage(id);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const body = text.trim();
    if (!body || send.isPending) return;
    setError(null);
    send.mutate(body, { onSuccess: () => setText(''), onError: (e) => setError(apiMessage(e, 'Could not send. Please try again.')) });
  };

  if (disabled) return <p className="border-t px-4 py-3 text-center text-sm text-muted-foreground">This conversation is closed.</p>;
  return (
    <form className="border-t p-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {error && <p role="alert" className="mb-2 rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
      <div className="flex items-end gap-2">
        <textarea
          aria-label="Message" rows={1} value={text} maxLength={2000} placeholder="Write a message"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
          className="max-h-32 min-h-9 flex-1 resize-none rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <Button type="submit" size="icon" aria-label="Send" disabled={!text.trim() || send.isPending}><Send /></Button>
      </div>
    </form>
  );
}

function ThreadView({ id, base }: { id: string; base: string }) {
  const { data, isPending, isError, refetch } = useThread(id);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [offering, setOffering] = useState(false);
  const [showBookings, setShowBookings] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches);
  const count = data?.messages.length ?? 0;

  // Follow new messages, unless the reader has scrolled up to re-read something.
  useLayoutEffect(() => { const el = scroller.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [count, id]);
  useEffect(() => { stick.current = true; }, [id]);

  if (isPending) return <div className="space-y-3 p-4"><Skeleton className="h-10 w-2/3" /><Skeleton className="ml-auto h-10 w-1/2" /></div>;
  if (isError || !data) return <ErrorState message="We couldn't load this conversation." onRetry={() => void refetch()} />;

  const open = data.bookings.filter((b) => ['OFFERED', 'AWAITING_PAYMENT', 'PAID', 'DISPUTED'].includes(b.status));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <Link to={base} className="rounded-md p-1 text-muted-foreground hover:bg-muted lg:hidden" aria-label="Back to messages"><ArrowLeft className="size-5" /></Link>
        <VendorAvatar name={data.with.name} logoUrl={data.with.logoUrl} className="size-9 text-sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{data.with.name}</p>
          {data.with.slug && <Link to={`/vendors/${data.with.slug}`} className="text-xs text-primary hover:underline">View profile</Link>}
        </div>
        <ReportButton targetType="CONVERSATION" target={id} title="Report this conversation" label="Report" />
        {data.role === 'vendor' && !data.closed && <Button size="sm" variant="outline" onClick={() => setOffering(true)}>Make an offer</Button>}
      </header>
      <p className="flex items-center gap-2 border-b bg-muted/50 px-4 py-2 text-xs text-muted-foreground"><Lock className="size-3.5 shrink-0 text-primary" />Keep chat, quotes and payment on Event Karwalo. Phone numbers, links and payment details can't be shared here.</p>
      {open.length > 0 && (
        <div className="shrink-0 border-b bg-muted/20">
          <button type="button" onClick={() => setShowBookings((v) => !v)} aria-expanded={showBookings} className="flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm">
            <span className="min-w-0 truncate"><strong>{open.length === 1 ? open[0]!.title : `${open.length} bookings`}</strong><span className="text-muted-foreground"> · {open.length === 1 ? `${rupees(open[0]!.amount)} · ${STATUS_TEXT[open[0]!.status]}` : 'with this vendor'}</span></span>
            <span className="shrink-0 text-xs font-medium text-primary">{showBookings ? 'Hide' : 'Show'}</span>
          </button>
          {showBookings && <div className="max-h-64 space-y-2 overflow-y-auto px-3 pb-3">{open.map((b) => <BookingCard key={b.id} b={b} payments={data.payments} compact />)}</div>}
        </div>
      )}
      <div ref={scroller} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4" aria-live="polite">
        {data.messages.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">Say hello and share the date, place and what you need.</p>}
        {data.messages.map((m) => (
          <div key={m.id} className={cn('flex', m.mine ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[80%] rounded-2xl px-3.5 py-2 text-sm', m.mine ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md bg-muted')}>
              <p className="break-words whitespace-pre-wrap">{m.body}</p>
              <p className={cn('mt-0.5 text-right text-[10px]', m.mine ? 'text-primary-foreground/70' : 'text-muted-foreground')}>{time(m.createdAt)}</p>
            </div>
          </div>
        ))}
      </div>
      <Composer id={id} disabled={data.closed} />
      {offering && <OfferDialog conversationId={id} customerName={data.with.name} onClose={() => setOffering(false)} />}
    </div>
  );
}

/** Two panes on desktop, one at a time on phones. `side` decides whose inbox this is; `base` is the route it lives at. */
export function MessagesView({ side, base }: { side: ChatSide; base: string }) {
  const { conversationId } = useParams();
  const list = useConversations(side);
  const navigate = useNavigate();

  // On a wide screen with threads but none open, open the newest one.
  useEffect(() => {
    if (!conversationId && list.data?.[0] && window.matchMedia('(min-width: 1024px)').matches) navigate(`${base}/${list.data[0].id}`, { replace: true });
  }, [conversationId, list.data, base, navigate]);

  return (
    <div className="grid h-[calc(100dvh-17rem)] min-h-[26rem] overflow-hidden lg:h-[calc(100dvh-13rem)] rounded-xl border bg-card shadow-sm lg:grid-cols-[20rem_minmax(0,1fr)]">
      <aside className={cn('min-h-0 overflow-y-auto border-r', conversationId && 'hidden lg:block')}>
        {list.isPending && <div className="space-y-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>}
        {list.isError && <ErrorState message="We couldn't load your messages." onRetry={() => void list.refetch()} />}
        {list.data && (list.data.length === 0
          ? <EmptyState art="messages" title="No messages yet">{side === 'vendor' ? 'When someone messages you from your profile, it shows up here.' : <>Find a vendor and send a message from their profile. <Link to="/vendors" className="font-medium text-primary hover:underline">Browse vendors</Link></>}</EmptyState>
          : <ThreadList items={list.data} activeId={conversationId} base={base} />)}
      </aside>
      <section className={cn('min-h-0', !conversationId && 'hidden lg:grid lg:place-items-center')}>
        {conversationId
          ? <ThreadView key={conversationId} id={conversationId} base={base} />
          : <p className="text-sm text-muted-foreground">Select a conversation</p>}
      </section>
    </div>
  );
}

export function CustomerMessagesPage() {
  return (
    <div className="max-w-6xl">
      <h1 className="mb-5 font-heading text-3xl font-semibold">Messages</h1>
      <MessagesView side="customer" base="/messages" />
    </div>
  );
}

export function VendorMessagesPage() {
  return (
    <div>
      <h1 className="mb-5 text-3xl font-semibold">Messages</h1>
      <MessagesView side="vendor" base="/vendor/messages" />
    </div>
  );
}
