import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { useMarkRead, useNotificationPrefs, useNotifications, useSetNotificationPrefs, useUnreadNotifications, type AppNotification } from './notifications.api';

const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)} d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

/** One row. Opening it marks it read and goes to where it points. */
function Row({ n, onOpen }: { n: AppNotification; onOpen: (n: AppNotification) => void }) {
  return (
    <button type="button" onClick={() => onOpen(n)} className={cn('flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-muted/60', !n.readAt && 'bg-primary/5')}>
      <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-primary')} aria-label={n.readAt ? undefined : 'Unread'} />
      <span className="min-w-0 flex-1">
        <span className={cn('block text-sm', !n.readAt && 'font-semibold')}>{n.title}</span>
        {n.body && <span className="mt-0.5 block text-xs text-muted-foreground">{n.body}</span>}
        <span className="mt-1 block text-[11px] text-muted-foreground">{ago(n.createdAt)}</span>
      </span>
    </button>
  );
}

function useOpen(after?: () => void) {
  const navigate = useNavigate();
  const mark = useMarkRead();
  return (n: AppNotification) => {
    if (!n.readAt) mark.mutate({ ids: [n.id] });
    after?.();
    if (n.url) navigate(n.url);
  };
}

/** The bell in a header: a count of unread items and a short list that opens beneath it. */
export function NotificationBell({ allUrl, className }: { allUrl: string; className?: string }) {
  const unread = useUnreadNotifications(true).data ?? 0;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = useNotifications(open);
  const mark = useMarkRead();
  const openRow = useOpen(() => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div ref={box} className={cn('relative', className)}>
      <button type="button" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} aria-expanded={open} onClick={() => setOpen((o) => !o)} className="relative rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground">
        <Bell className="size-5" />
        {unread > 0 && <span className="absolute top-0.5 right-0.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifications" className="absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border bg-card shadow-lg">
          <div className="flex items-center justify-between border-b px-4 py-2.5">
            <p className="text-sm font-semibold">Notifications</p>
            {unread > 0 && <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => mark.mutate({ all: true })}>Mark all read</button>}
          </div>
          <div className="max-h-96 divide-y overflow-y-auto">
            {list.isPending && <div className="space-y-2 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>}
            {list.data && list.data.notifications.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted-foreground">You are all caught up.</p>}
            {list.data?.notifications.slice(0, 8).map((n) => <Row key={n.id} n={n} onOpen={openRow} />)}
          </div>
          <Link to={allUrl} onClick={() => setOpen(false)} className="block border-t px-4 py-2.5 text-center text-sm font-medium text-primary hover:bg-muted/60">See all</Link>
        </div>
      )}
    </div>
  );
}

/** Everything, newest first, plus the choice about email. */
export function NotificationsList() {
  const { data, isPending, isError, refetch } = useNotifications();
  const mark = useMarkRead();
  const open = useOpen();
  const prefs = useNotificationPrefs();
  const setPrefs = useSetNotificationPrefs();
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 rounded-xl border bg-card p-4 shadow-sm">
        <div>
          <p className="font-semibold">Email me about important things</p>
          <p className="text-sm text-muted-foreground">{prefs.data && !prefs.data.emailAvailable ? 'Email is not set up on this platform yet, so you will only see notifications here.' : 'New requests, bids, offers, payments and payouts. Chat messages are emailed at most once per conversation until you read them.'}</p>
        </div>
        <Switch aria-label="Email notifications" checked={prefs.data?.email ?? true} disabled={prefs.isPending || setPrefs.isPending} onCheckedChange={(on) => setPrefs.mutate(on)} />
      </div>

      <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <p className="text-sm font-semibold">{data ? `${data.unread} unread` : 'Notifications'}</p>
          {!!data?.unread && <Button size="sm" variant="ghost" onClick={() => mark.mutate({ all: true })}>Mark all read</Button>}
        </div>
        {isPending && <div className="space-y-3 p-4"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>}
        {isError && <ErrorState message="We couldn't load your notifications." onRetry={() => void refetch()} />}
        {data && (data.notifications.length === 0
          ? <EmptyState title="Nothing yet">Updates about your requests, bids, bookings and messages appear here.</EmptyState>
          : <div className="divide-y">{data.notifications.map((n) => <Row key={n.id} n={n} onOpen={open} />)}</div>)}
      </div>
    </div>
  );
}

export function CustomerNotificationsPage() {
  return <div className="mx-auto max-w-2xl px-5 py-8"><h1 className="mb-5 font-heading text-3xl font-semibold">Notifications</h1><NotificationsList /></div>;
}

export function VendorNotificationsPage() {
  return <div className="max-w-2xl"><h1 className="mb-5 text-3xl font-semibold">Notifications</h1><NotificationsList /></div>;
}
