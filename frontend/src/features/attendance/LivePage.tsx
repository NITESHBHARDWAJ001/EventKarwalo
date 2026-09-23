import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, Clock, Megaphone, ScanLine, Users } from 'lucide-react';
import { ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useLive } from '@/features/qr/qr.api';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';

const tf = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

function Tile({ label, value, sub, tone, className }: { label: string; value: React.ReactNode; sub?: string; tone?: string; className?: string }) {
  return (
    <div className={cn('rounded-2xl border bg-card p-5 shadow-sm', className)}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={cn('mt-1 font-heading text-5xl font-semibold tabular-nums', tone)}>{value}</p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

/** The event-day command centre: what is happening right now, and what needs attention. Refreshes on its own. */
export function LivePage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const allowed = can(PERMISSIONS.ATTENDANCE_VIEW, eventId);
  const live = useLive(org.id, eventId, allowed);
  const base = `/o/${org.slug}/events/${eventId}`;

  if (!allowed) return <PermissionDenied />;
  if (live.isPending) return <ListSkeleton rows={3} />;
  if (live.isError) return <ErrorState message={live.error.message} onRetry={() => void live.refetch()} />;
  const l = live.data;
  const issues = l.openIssues.blockedTasks + l.openIssues.overdueTasks;
  const pct = l.registrations.approved > 0 ? Math.min(100, (l.checkedIn / l.registrations.approved) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-3 text-xl font-semibold">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success/15 px-3 py-1 font-sans text-sm font-semibold text-success"><span className="size-2 animate-pulse rounded-full bg-success" />LIVE</span>
            {l.event.name}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">Updates every 15 seconds · {tf(l.now)}</p>
        </div>
        {can(PERMISSIONS.QR_SCAN, eventId) && <Button size="lg" render={<Link to={`${base}/check-in`} />} nativeButton={false}><ScanLine /> Open scanner</Button>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Checked in" value={l.checkedIn} tone="text-success" sub={`of ${l.registrations.approved} approved${l.attendanceRate != null ? ` · ${l.attendanceRate}%` : ''}`} className="lg:col-span-2" />
        <Tile label="Active sessions" value={l.activeSessions.length} sub={l.activeSessions.map((s) => s.name).join(', ') || 'None right now'} />
        <Tile label="Volunteers" value={l.volunteers} sub="assigned to this event" />
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Attendance" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-success transition-[width] duration-700" style={{ width: `${pct}%` }} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border bg-card p-6 shadow-sm">
          <h3 className="flex items-center gap-2 font-sans text-base font-semibold"><Clock className="size-4 text-muted-foreground" />Sessions</h3>
          {l.activeSessions.length === 0 && l.upcoming.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">No sessions on the schedule.</p> : (
            <ul className="mt-4 divide-y">
              {l.activeSessions.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span><span className="mr-2 rounded bg-success/15 px-1.5 py-0.5 text-[11px] font-semibold text-success">NOW</span><span className="font-medium">{s.name}</span><span className="block text-xs text-muted-foreground">{s.location ?? 'No room'} · until {tf(s.endsAt)}</span></span>
                  <span className="text-xs text-muted-foreground tabular-nums">{s.checkedIn} in</span>
                </li>
              ))}
              {l.upcoming.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span><span className="font-medium">{s.name}</span><span className="block text-xs text-muted-foreground">{s.location ?? 'No room'}</span></span>
                  <span className="text-xs text-muted-foreground tabular-nums">{new Date(s.startsAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border bg-card p-6 shadow-sm">
          <h3 className="flex items-center gap-2 font-sans text-base font-semibold"><Users className="size-4 text-muted-foreground" />Latest check-ins</h3>
          {l.recent.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">No one has checked in yet.</p> : (
            <ul className="mt-4 divide-y">
              {l.recent.map((r) => <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm"><span className="font-medium">{r.label}</span><span className="text-xs text-muted-foreground tabular-nums">{tf(r.checkedInAt)}</span></li>)}
            </ul>
          )}
        </section>

        <section className={cn('rounded-2xl border p-6 shadow-sm', issues > 0 ? 'border-warning/50 bg-warning/5' : 'bg-card')}>
          <h3 className="flex items-center gap-2 font-sans text-base font-semibold"><AlertTriangle className={cn('size-4', issues > 0 ? 'text-warning' : 'text-muted-foreground')} />Open issues</h3>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-muted/60 px-3 py-2.5"><dt className="text-xs text-muted-foreground">Blocked tasks</dt><dd className={cn('font-heading text-3xl font-semibold tabular-nums', l.openIssues.blockedTasks > 0 && 'text-warning')}>{l.openIssues.blockedTasks}</dd></div>
            <div className="rounded-lg bg-muted/60 px-3 py-2.5"><dt className="text-xs text-muted-foreground">Overdue tasks</dt><dd className={cn('font-heading text-3xl font-semibold tabular-nums', l.openIssues.overdueTasks > 0 && 'text-destructive')}>{l.openIssues.overdueTasks}</dd></div>
          </dl>
          {can(PERMISSIONS.TASK_VIEW, eventId) && issues > 0 && <Link to={`${base}/tasks`} className="mt-3 inline-block text-sm font-medium text-primary hover:underline">Review tasks</Link>}
        </section>

        <section className="rounded-2xl border bg-card p-6 shadow-sm">
          <h3 className="flex items-center gap-2 font-sans text-base font-semibold"><Megaphone className="size-4 text-muted-foreground" />Announcements</h3>
          {l.announcements.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">Nothing is live right now.</p> : (
            <ul className="mt-4 divide-y">{l.announcements.map((a) => <li key={a.id} className="py-2.5 text-sm font-medium">{a.priority !== 'NORMAL' && <span className="mr-2 text-xs uppercase text-warning">{a.priority.toLowerCase()}</span>}{a.title}</li>)}</ul>
          )}
        </section>
      </div>
    </div>
  );
}
