import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { useSession } from '@/stores/session.store';
import { EmptyState } from '@/components/states';
import { Link } from 'react-router-dom';
import { ArrowRight, ShieldAlert } from 'lucide-react';
import { usePlatformOverview } from '@/features/platform/platform.api';
import { useEvents } from '@/features/events/events.api';
import { useMembers } from '@/features/members/members.api';
import { useOrgRoles } from '@/features/roles/roles.api';
import { EventCard } from '@/features/events/EventCard';
import { Skeleton } from '@/components/ui/skeleton';

/** Each role should open on the one question it cares about (product spec §51). */
function useFocusQuestion() {
  const { canAny } = useOrg();
  if (canAny(PERMISSIONS.ROLE_UPDATE)) return 'Are your events under control?';
  if (canAny(PERMISSIONS.EVENT_UPDATE)) return 'What needs your attention?';
  if (canAny(PERMISSIONS.TASK_UPDATE)) return 'What do you need to do now?';
  if (canAny(PERMISSIONS.SUBMISSION_VIEW)) return 'What do you need to evaluate?';
  return 'Where do you need to go?';
}

function Stat({ label, value, loading }: { label: string; value?: number; loading: boolean }) {
  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm">
      <p className="text-sm text-muted-foreground">{label}</p>
      {loading ? <Skeleton className="mt-2 h-9 w-14" /> : <p className="mt-1 font-heading text-4xl font-semibold tabular-nums">{value ?? 0}</p>}
    </div>
  );
}

export function DashboardPage() {
  const { org, can, canAny } = useOrg();
  const name = useSession((s) => s.me?.user.name.split(' ')[0]);
  const question = useFocusQuestion();

  const members = useMembers(org.id, can(PERMISSIONS.USER_VIEW));
  const roles = useOrgRoles(org.id, can(PERMISSIONS.ROLE_VIEW));

  const platform = usePlatformOverview(can(PERMISSIONS.PLATFORM_MANAGE));
  const waiting = (platform.data?.attention ?? []).filter((a) => a.count > 0);
  const events = useEvents(org.id);
  const upcoming = (events.data ?? []).filter((e) => e.status !== 'ARCHIVED' && e.status !== 'COMPLETED').slice(0, 3);

  return (
    <div>
      <p className="text-sm font-medium text-muted-foreground">Hello, {name}</p>
      <h1 className="mt-1 text-4xl font-semibold">{question}</h1>

      {can(PERMISSIONS.PLATFORM_MANAGE) && waiting.length > 0 && (
        <Link to={`/o/${org.slug}/platform`} className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm hover:bg-warning/15">
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1"><ShieldAlert className="size-4 text-warning" /><strong>Platform needs you:</strong>{waiting.map((a) => <span key={a.key}>{a.label}: <strong>{a.count}</strong></span>)}</span>
          <ArrowRight className="size-4" />
        </Link>
      )}

      {(can(PERMISSIONS.USER_VIEW) || can(PERMISSIONS.ROLE_VIEW)) && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {can(PERMISSIONS.USER_VIEW) && <Stat label="People in workspace" value={members.data?.length} loading={members.isPending} />}
          {can(PERMISSIONS.ROLE_VIEW) && <Stat label="Roles available" value={roles.data?.length} loading={roles.isPending} />}
        </div>
      )}

      {canAny(PERMISSIONS.EVENT_VIEW) && (
        <section className="mt-10">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xl font-semibold">Upcoming events</h2>
            <Link to={`/o/${org.slug}/events`} className="text-sm font-medium text-primary hover:underline">View all</Link>
          </div>
          <div className="mt-4">
            {events.isPending && <Skeleton className="h-44 rounded-xl" />}
            {events.data && upcoming.length === 0 && (
              <div className="rounded-xl border bg-card shadow-sm">
                <EmptyState title="No events yet">Events you create for {org.name} will appear here, along with what needs attention on each.</EmptyState>
              </div>
            )}
            {upcoming.length > 0 && (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {upcoming.map((e) => <EventCard key={e.id} event={e} to={`/o/${org.slug}/events/${e.id}`} />)}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
