import { Link, Outlet, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarDays, MapPin } from 'lucide-react';
import { ApiError } from '@/api/client';
import { BrandWordmark } from '@/components/Brand';
import { EmptyState, ErrorState, FullScreenLoader, ListSkeleton } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useSession } from '@/stores/session.store';
import { formatDateRange } from '@/utils/format';
import { PortalDashboard } from './PortalDashboard';
import { useJudgeRounds } from '@/features/judging/judging.api';
import { TYPE_LABEL, useGuestPortal, useMyEvent, useParticipations, type RegStatus } from './portal.api';

const STATUS_TEXT: Record<RegStatus, string> = { received: 'Received', in_review: 'In review', approved: 'Approved', not_approved: 'Not approved', closed: 'Closed' };
const STATUS_TONE: Record<RegStatus, string> = { received: 'bg-info/15 text-info', in_review: 'bg-warning/15 text-warning', approved: 'bg-success/15 text-success', not_approved: 'bg-destructive/10 text-destructive', closed: 'bg-muted text-muted-foreground' };

/** Shell for the signed-in person's own area (/me): no organization needed. */
export function MeLayout() {
  const me = useSession((s) => s.me)!;
  const logout = useSession((s) => s.logout);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const judging = useJudgeRounds();
  const signOut = async () => { await logout(); qc.clear(); navigate('/login', { replace: true }); };
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-5 py-3">
          <Link to="/me" aria-label="My events"><BrandWordmark /></Link>
          <nav aria-label="Account" className="ml-auto flex items-center gap-1 text-sm">
            {me.organizations.length > 0 && <Button variant="ghost" size="sm" render={<Link to="/select-org" state={{ switching: true }} />} nativeButton={false}>Workspaces</Button>}
            {(judging.data?.length ?? 0) > 0 && <Button variant="ghost" size="sm" render={<Link to="/me/judging" />} nativeButton={false}>Judging</Button>}
            <Button variant="ghost" size="sm" render={<Link to="/events" />} nativeButton={false}>Find events</Button>
            <Button variant="ghost" size="sm" render={<Link to="/home" />} nativeButton={false}>Hiring</Button>
            <Button variant="ghost" size="sm" render={<Link to="/account" />} nativeButton={false}>Account</Button>
            <Button variant="outline" size="sm" onClick={() => void signOut()}>Sign out</Button>
          </nav>
        </div>
      </header>
      <Outlet />
    </div>
  );
}

/** /me — every event registered under this account's email. */
export function MyEventsPage() {
  const me = useSession((s) => s.me)!;
  const q = useParticipations();
  const upcoming = q.data?.filter((p) => p.upcoming) ?? [];
  const past = q.data?.filter((p) => !p.upcoming) ?? [];
  return (
    <main className="mx-auto max-w-5xl px-5 py-10">
      <h1 className="text-3xl font-semibold">My events</h1>
      <p className="mt-1 text-sm text-muted-foreground">Registrations made with <span className="font-medium text-foreground">{me.user.email}</span>. Registered with a different email? Use the reference code on the event page, or sign up with that email.</p>
      {q.isPending ? <div className="mt-8"><ListSkeleton rows={3} /></div>
        : q.isError ? <ErrorState message="Could not load your events." onRetry={() => void q.refetch()} />
        : q.data.length === 0 ? (
          <EmptyState title="Nothing here yet" action={<Button render={<Link to="/events" />} nativeButton={false}>Browse events</Button>}>
            When you register for an event with this email address, it shows up here with your pass, schedule and updates.
          </EmptyState>
        ) : (
          <>
            {[['Upcoming', upcoming], ['Past', past]].map(([label, rows]) => (rows as typeof upcoming).length > 0 && (
              <section key={label as string} className="mt-8">
                <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">{label as string}</h2>
                <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                  {(rows as typeof upcoming).map((p) => (
                    <li key={p.event.slug}>
                      <Link to={`/me/events/${p.event.slug}`} className="group flex h-full flex-col overflow-hidden rounded-2xl border bg-card shadow-sm transition-shadow hover:shadow-md">
                        {p.event.coverImageUrl && <img src={p.event.coverImageUrl} alt="" className="h-28 w-full object-cover" />}
                        <div className="flex flex-1 flex-col gap-2 p-5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_TONE[p.status]}`}>{STATUS_TEXT[p.status]}</span>
                            {p.types.map((t) => <span key={t} className="rounded-full bg-muted px-2.5 py-0.5 text-xs">{TYPE_LABEL[t]}</span>)}
                          </div>
                          <h3 className="font-heading text-xl font-semibold group-hover:text-primary">{p.event.name}</h3>
                          <p className="text-sm text-muted-foreground">{p.event.organizer.name}</p>
                          <p className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-2 text-xs text-muted-foreground">
                            {p.event.startsAt && <span className="inline-flex items-center gap-1"><CalendarDays className="size-3.5" />{formatDateRange(p.event.startsAt, p.event.endsAt)}</span>}
                            {p.event.location && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{p.event.location}</span>}
                          </p>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
    </main>
  );
}

/** /me/events/:slug — the signed-in view (tasks, assignments, all registrations for the event). */
export function MyEventPage() {
  const { slug = '' } = useParams();
  const q = useMyEvent(slug);
  if (q.isPending) return <FullScreenLoader />;
  if (q.isError) {
    return (
      <div className="grid place-items-center px-5 py-20">
        {q.error instanceof ApiError && q.error.status === 404
          ? <EmptyState title="We couldn't find that registration" action={<Link to="/me" className="text-sm font-medium text-primary hover:underline">Back to my events</Link>}>There is no registration for this event under your email address.</EmptyState>
          : <ErrorState message="Could not load this event." onRetry={() => void q.refetch()} />}
      </div>
    );
  }
  return <PortalDashboard view={q.data} slugForTasks={slug} onRefresh={() => void q.refetch()} refreshing={q.isFetching} />;
}

/** /e/:slug/registration/:ref — guest mode: the reference code opens one registration, read-only. */
export function GuestPortalPage() {
  const { slug = '', ref = '' } = useParams();
  const q = useGuestPortal(ref);
  if (q.isPending) return <FullScreenLoader />;
  if (q.isError) {
    return (
      <div className="grid min-h-screen place-items-center px-5">
        <div className="text-center">
          <EmptyState title="We couldn't find that registration">Check the reference code and try again. It looks like <code className="font-mono">XXXX-XXXX-XXXX</code>.</EmptyState>
          <Link to={`/e/${slug}#register`} className="text-sm font-medium text-primary hover:underline">Back to the event</Link>
        </div>
      </div>
    );
  }
  return <PortalDashboard view={q.data} slugForTasks={q.data.event.slug} onRefresh={() => void q.refetch()} refreshing={q.isFetching} />;
}
