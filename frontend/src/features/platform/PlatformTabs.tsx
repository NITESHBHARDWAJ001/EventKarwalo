import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, CalendarDays, CheckCircle2, Store, Users } from 'lucide-react';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { useOrg } from '@/hooks/useOrg';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/format';
import { apiMessage, rupees } from '@/features/vendors/vendor-ui';
import {
  useSetFlag, useSetOrgActive, useSetUserActive, usePlatformActivity, usePlatformFlags, usePlatformOrgs, usePlatformOverview, usePlatformUsers,
  type PlatformActivityItem,
} from './platform.api';

const selectClass = 'h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';
const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function Stat({ icon: Icon, label, value, hint }: { icon: typeof Users; label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <p className="flex items-center gap-2 text-sm text-muted-foreground"><Icon className="size-4" />{label}</p>
      <p className="mt-1 font-heading text-3xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Where to look first: the things waiting on a decision, then the platform's numbers. */
export function PlatformOverview({ onGo }: { onGo: (tab: string) => void }) {
  const { org } = useOrg();
  const { data: o, isPending, isError, refetch } = usePlatformOverview();
  if (isPending) return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>;
  if (isError) return <ErrorState message="We couldn't load the platform overview." onRetry={() => void refetch()} />;
  const waiting = o.attention.filter((a) => a.count > 0);
  const max = Math.max(1, ...o.signups.map((s) => s.count));
  const m = o.marketplace;
  return (
    <div className="space-y-8">
      <section aria-label="Needs your attention">
        <h2 className="mb-3 text-lg font-semibold">Needs your attention</h2>
        {waiting.length === 0
          ? <p className="flex items-center gap-2 rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground"><CheckCircle2 className="size-4 text-success" />Nothing is waiting on you.</p>
          : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {waiting.map((a) => (
                <li key={a.key}>
                  <Link to={`/o/${org.slug}/${a.to}`} className="flex items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm font-medium hover:bg-warning/15">
                    <span>{a.label}: <strong className="font-heading text-xl tabular-nums">{a.count}</strong>{a.amount ? ` (${rupees(a.amount)})` : ''}</span><ArrowRight className="size-4 shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
      </section>

      <section aria-label="Platform numbers" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={Building2} label="Organizations" value={o.totals.organizations} hint={o.totals.organizationsInactive ? `${o.totals.organizationsInactive} inactive` : undefined} />
        <Stat icon={Users} label="People" value={o.totals.users} hint={o.totals.usersInactive ? `${o.totals.usersInactive} deactivated` : undefined} />
        <Stat icon={CalendarDays} label="Events" value={o.totals.events} hint={Object.entries(o.totals.eventsByStatus).map(([s, n]) => `${n} ${s.toLowerCase()}`).join(' · ') || undefined} />
        <Stat icon={Store} label="Live vendors" value={m.vendors.active} hint={`${m.vendors.pending} waiting · ${m.vendors.suspended + m.vendors.blocked} hidden or blocked`} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="font-semibold">New sign-ups, last 14 days</h2>
          <div className="mt-4 flex h-28 items-end gap-1" role="img" aria-label={`Sign-ups per day, ${o.signups.reduce((a, s) => a + s.count, 0)} in total`}>
            {o.signups.map((s) => (
              <div key={s.date} className="flex flex-1 flex-col items-center justify-end gap-1" title={`${day(s.date)}: ${s.count}`}>
                <div className="w-full rounded-t bg-primary/70" style={{ height: `${Math.max(s.count ? 8 : 2, (s.count / max) * 100)}%` }} />
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{o.signups.reduce((a, s) => a + s.count, 0)} new people in two weeks.</p>
        </section>

        <section className="rounded-xl border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Marketplace</h2>
            <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', m.enabled ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground')}>{m.enabled ? 'Open' : 'Closed'}</span>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Payments</dt><dd className="text-right font-medium">{m.paymentsEnabled ? 'On' : 'Off'}</dd>
            <dt className="text-muted-foreground">Open requests</dt><dd className="text-right font-medium">{m.openRequests}</dd>
            <dt className="text-muted-foreground">Paid, upcoming jobs</dt><dd className="text-right font-medium">{m.bookings.paid}</dd>
            <dt className="text-muted-foreground">Completed jobs</dt><dd className="text-right font-medium">{m.bookings.completed}</dd>
            <dt className="text-muted-foreground">Completed volume</dt><dd className="text-right font-medium">{rupees(m.completedVolume)}</dd>
            <dt className="text-muted-foreground">Commission earned</dt><dd className="text-right font-medium">{rupees(m.commissionEarned)}</dd>
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" render={<Link to={`/o/${org.slug}/marketplace`} />} nativeButton={false}>Open marketplace</Button>
            <Button size="sm" variant="ghost" onClick={() => onGo('switches')}>Switches</Button>
          </div>
        </section>
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Newest organizations</h2><button type="button" className="text-sm font-medium text-primary hover:underline" onClick={() => onGo('organizations')}>See all</button></div>
        {o.recentOrganizations.length === 0 ? <EmptyState title="No organizations yet">Organizations appear here when they sign up.</EmptyState> : (
          <ul className="divide-y rounded-xl border bg-card">
            {o.recentOrganizations.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span className="font-medium">{r.name}</span>
                <span className="text-xs text-muted-foreground">{r.members} people · {r.events} events · joined {day(r.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ organizations

export function OrganizationsTab() {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const { data, isPending, isError, refetch, isPlaceholderData } = usePlatformOrgs(q);
  const set = useSetOrgActive();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Every organization on the platform. Deactivating one hides its public pages and events from the directory; its members can still sign in.</p>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setQ(text.trim()); }}>
        <Input aria-label="Search organizations" className="max-w-xs" value={text} maxLength={80} onChange={(e) => setText(e.target.value)} placeholder="Name, address or city" />
        <Button type="submit" variant="outline">Search</Button>
      </form>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {isPending && <ListSkeleton rows={3} />}
      {isError && <ErrorState message="Could not load organizations." onRetry={() => void refetch()} />}
      {data && (data.length === 0 ? <EmptyState title="No organizations match">Try a different search.</EmptyState> : (
        <ul className={cn('divide-y rounded-xl border bg-card shadow-sm', isPlaceholderData && 'opacity-60')}>
          {data.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1 basis-56">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">{o.name}{!o.isActive && <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Inactive</span>}</p>
                <p className="text-xs text-muted-foreground">{o.type.toLowerCase()}{o.city && ` · ${o.city}`} · {o.members} people · {o.events} events · joined {day(o.createdAt)}</p>
              </div>
              <Button size="sm" variant="outline" disabled={set.isPending} onClick={() => { setError(null); set.mutate({ id: o.id, isActive: !o.isActive }, { onError: (e) => setError(apiMessage(e, 'Could not update.')) }); }}>
                {o.isActive ? 'Deactivate' : 'Restore'}
              </Button>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ people

export function UsersTab({ selfEmail }: { selfEmail?: string }) {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { data, isPending, isError, refetch, isPlaceholderData } = usePlatformUsers(q, page);
  const set = useSetUserActive();
  const [error, setError] = useState<string | null>(null);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Everyone with an account. Deactivating someone stops them signing in and ends their sessions. Nothing they created is deleted.</p>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setPage(1); setQ(text.trim()); }}>
        <Input aria-label="Search people" className="max-w-xs" value={text} maxLength={80} onChange={(e) => setText(e.target.value)} placeholder="Name or email" />
        <Button type="submit" variant="outline">Search</Button>
      </form>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {isPending && <ListSkeleton rows={4} />}
      {isError && <ErrorState message="Could not load people." onRetry={() => void refetch()} />}
      {data && (data.users.length === 0 ? <EmptyState title="No one matches">Try a different search.</EmptyState> : (
        <ul className={cn('divide-y rounded-xl border bg-card shadow-sm', isPlaceholderData && 'opacity-60')}>
          {data.users.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1 basis-56">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">{u.name}
                  {!u.isActive && <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive">Deactivated</span>}
                  {u.vendor && <span className="rounded-full bg-info/12 px-2 py-0.5 text-xs text-info">Vendor: {u.vendor.businessName}</span>}
                </p>
                <p className="truncate text-xs text-muted-foreground">{u.email} · {u.organizations} organization{u.organizations === 1 ? '' : 's'} · joined {day(u.createdAt)}</p>
              </div>
              {u.email !== selfEmail && (
                <Button size="sm" variant={u.isActive ? 'outline' : 'default'} disabled={set.isPending} onClick={() => { setError(null); set.mutate({ id: u.id, isActive: !u.isActive }, { onError: (e) => setError(apiMessage(e, 'Could not update.')) }); }}>
                  {u.isActive ? 'Deactivate' : 'Reactivate'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ))}
      {data && data.total > data.pageSize && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>{data.total} people</span>
          <div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button><span>{page} / {pages}</span><Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button></div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ switches

export function SwitchesTab() {
  const { data, isPending, isError, refetch } = usePlatformFlags();
  const set = useSetFlag();
  const [error, setError] = useState<string | null>(null);
  if (isPending) return <ListSkeleton rows={4} />;
  if (isError) return <ErrorState message="Could not load the switches." onRetry={() => void refetch()} />;
  const groups = [...new Set(data.map((f) => f.group))];
  return (
    <div className="space-y-8">
      <p className="text-sm text-muted-foreground">Turn whole parts of the product on or off for everyone. An organization or event can still have its own setting on top of this.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {groups.map((g) => (
        <section key={g}>
          <h2 className="mb-3 font-semibold">{g}</h2>
          <ul className="divide-y rounded-xl border bg-card shadow-sm">
            {data.filter((f) => f.group === g).map((f) => (
              <li key={f.key} className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{f.label}{f.customized && f.enabled !== f.default && <span className="ml-2 rounded-full bg-warning/15 px-2 py-0.5 text-xs font-normal text-warning">Changed from default</span>}</p>
                  <p className="text-xs text-muted-foreground">{f.hint}</p>
                </div>
                <Switch aria-label={`${f.label} is on`} checked={f.enabled} disabled={set.isPending}
                  onCheckedChange={(on) => { setError(null); set.mutate({ key: f.key, enabled: on }, { onError: (e) => setError(apiMessage(e, 'Could not change it.')) }); }} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ activity

const humanize = (s: string) => s.replace(/[._]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
const sentence = (action: string) => {
  const [entity, verb] = action.split('.') as [string, string | undefined];
  return verb ? `${humanize(verb)} · ${humanize(entity)}` : humanize(entity);
};
function detail(a: PlatformActivityItem): string {
  const m = a.metadata ?? {};
  const bits = [m.name, m.email, m.key, m.title].filter((v): v is string => typeof v === 'string' && v.length > 0);
  if (typeof m.enabled === 'boolean') bits.push(m.enabled ? 'turned on' : 'turned off');
  return bits.join(' · ');
}

export function ActivityTab() {
  const [page, setPage] = useState(1);
  const [entity, setEntity] = useState('');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const { data, isPending, isError, refetch, isPlaceholderData } = usePlatformActivity({ page, q, entity });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Everything done on the platform, across all organizations, newest first.</p>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setPage(1); setQ(text.trim()); }}>
        <Input aria-label="Search activity" className="max-w-xs" value={text} maxLength={80} onChange={(e) => setText(e.target.value)} placeholder="Action or person, e.g. deactivated" />
        <select aria-label="Filter by type" className={selectClass} value={entity} onChange={(e) => { setPage(1); setEntity(e.target.value); }}>
          <option value="">Everything</option>
          {data?.entities.map((en) => <option key={en} value={en}>{humanize(en)}</option>)}
        </select>
        <Button type="submit" variant="outline">Search</Button>
      </form>
      {isPending && <ListSkeleton />}
      {isError && <ErrorState message="Could not load activity." onRetry={() => void refetch()} />}
      {data && (data.items.length === 0 ? <EmptyState title="Nothing here">No activity matches.</EmptyState> : (
        <ul className={cn('divide-y rounded-xl border bg-card shadow-sm', isPlaceholderData && 'opacity-60')}>
          {data.items.map((a) => (
            <li key={a.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 p-4">
              <div className="min-w-0">
                <p className="text-sm font-medium capitalize">{sentence(a.action)}</p>
                {detail(a) && <p className="truncate text-sm text-muted-foreground">{detail(a)}</p>}
                <p className="mt-0.5 text-xs text-muted-foreground">{a.actor ? `${a.actor.name} (${a.actor.email})` : 'Public visitor / system'}{a.orgName && ` · ${a.orgName}`}</p>
              </div>
              <time dateTime={a.createdAt} className="shrink-0 text-xs text-muted-foreground">{formatDateTime(a.createdAt)}</time>
            </li>
          ))}
        </ul>
      ))}
      {data && data.total > data.pageSize && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>{data.total} entries</span>
          <div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button><span>{page} / {pages}</span><Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button></div>
        </div>
      )}
    </div>
  );
}
