import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, CheckCircle2, Circle, History, Plus, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { Panel, StatTile, WelcomeBanner } from '@/components/dashboard';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PERMISSIONS } from '@/config/permissions';
import { EventCard } from '@/features/events/EventCard';
import { useEvents } from '@/features/events/events.api';
import { useMembers } from '@/features/members/members.api';
import { useAudit } from '@/features/organizations/organizations.api';
import { usePlatformOverview } from '@/features/platform/platform.api';
import { useOrgRoles } from '@/features/roles/roles.api';
import { useOrg } from '@/hooks/useOrg';
import { useSession } from '@/stores/session.store';
import { formatDateTime } from '@/utils/format';

/** Each role should open on the one question it cares about (product spec §51). */
function useFocusQuestion() {
  const { canAny } = useOrg();
  if (canAny(PERMISSIONS.ROLE_UPDATE)) return 'Are your events under control?';
  if (canAny(PERMISSIONS.EVENT_UPDATE)) return 'What needs your attention?';
  if (canAny(PERMISSIONS.TASK_UPDATE)) return 'What do you need to do now?';
  if (canAny(PERMISSIONS.SUBMISSION_VIEW)) return 'What do you need to evaluate?';
  return 'Where do you need to go?';
}

const humanize = (s: string) => s.replace(/[._]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
const sentence = (action: string) => { const [entity, verb] = action.split('.') as [string, string | undefined]; return verb ? `${humanize(verb)} · ${humanize(entity)}` : humanize(entity); };

export function DashboardPage() {
  const { org, can, canAny } = useOrg();
  const name = useSession((s) => s.me?.user.name.split(' ')[0]);
  const question = useFocusQuestion();

  const members = useMembers(org.id, can(PERMISSIONS.USER_VIEW));
  const roles = useOrgRoles(org.id, can(PERMISSIONS.ROLE_VIEW));
  const events = useEvents(org.id);
  const activity = useAudit(org.id, { page: 1, entity: '', q: '' }, can(PERMISSIONS.AUDIT_VIEW));
  const platform = usePlatformOverview(can(PERMISSIONS.PLATFORM_MANAGE));

  const all = events.data ?? [];
  const live = all.filter((e) => e.status !== 'ARCHIVED' && e.status !== 'COMPLETED');
  const upcoming = live.slice(0, 3);
  const waiting = (platform.data?.attention ?? []).filter((a) => a.count > 0);
  const noEvents = events.data && all.length === 0;

  const steps = [
    { done: all.length > 0, label: 'Create your first event', to: `/o/${org.slug}/events` },
    { done: (members.data?.length ?? 0) > 1, label: 'Invite your team and give them roles', to: `/o/${org.slug}/members` },
    { done: all.some((e) => e.status === 'PUBLISHED' || e.status === 'LIVE' || e.status === 'COMPLETED'), label: 'Publish an event so people can register', to: `/o/${org.slug}/events` },
  ];

  return (
    <div className="space-y-8">
      <WelcomeBanner eyebrow={`Hello, ${name}`} title={question} actions={<>
        {canAny(PERMISSIONS.EVENT_VIEW) && <Button size="lg" render={<Link to={`/o/${org.slug}/events`} />} nativeButton={false}><Plus />{noEvents ? 'Create an event' : 'Your events'}</Button>}
        {can(PERMISSIONS.USER_VIEW) && <Button size="lg" variant="outline" className="border-white/30 bg-white/5 text-white hover:bg-white/10 hover:text-white" render={<Link to={`/o/${org.slug}/members`} />} nativeButton={false}><Users />People</Button>}
      </>}>
        {org.name}{events.data ? `: ${live.length} active event${live.length === 1 ? '' : 's'}` : ''}{members.data ? `, ${members.data.length} ${members.data.length === 1 ? 'person' : 'people'}` : ''}.
      </WelcomeBanner>

      {can(PERMISSIONS.PLATFORM_MANAGE) && waiting.length > 0 && (
        <Link to={`/o/${org.slug}/platform`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm hover:bg-warning/15">
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1"><ShieldAlert className="size-4 text-warning" /><strong>Platform needs you:</strong>{waiting.map((a) => <span key={a.key}>{a.label}: <strong>{a.count}</strong></span>)}</span>
          <ArrowRight className="size-4" />
        </Link>
      )}

      <section aria-label="At a glance" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {canAny(PERMISSIONS.EVENT_VIEW) && <StatTile to={`/o/${org.slug}/events`} icon={CalendarDays} tone="coral" label="Active events" value={live.length} hint={`${all.length} in total`} loading={events.isPending} />}
        {can(PERMISSIONS.USER_VIEW) && <StatTile to={`/o/${org.slug}/members`} icon={Users} tone="violet" label="People" value={members.data?.length ?? 0} loading={members.isPending} />}
        {can(PERMISSIONS.ROLE_VIEW) && <StatTile to={`/o/${org.slug}/roles`} icon={ShieldCheck} tone="mint" label="Roles" value={roles.data?.length ?? 0} loading={roles.isPending} />}
        {can(PERMISSIONS.AUDIT_VIEW) && <StatTile to={`/o/${org.slug}/activity`} icon={History} tone="sun" label="Changes logged" value={activity.data?.total ?? 0} hint="Who changed what" loading={activity.isPending} />}
      </section>

      {noEvents && can(PERMISSIONS.EVENT_VIEW) && (
        <section aria-label="Getting started" className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
          <h2 className="font-display text-lg font-bold">Get set up in three steps</h2>
          <ul className="mt-3 divide-y">
            {steps.map((s) => (
              <li key={s.label}>
                <Link to={s.to} className="flex items-center gap-3 py-3 text-sm hover:text-primary">
                  {s.done ? <CheckCircle2 className="size-5 text-success" /> : <Circle className="size-5 text-muted-foreground" />}
                  <span className={s.done ? 'flex-1 text-muted-foreground line-through' : 'flex-1 font-medium'}>{s.label}</span>
                  {!s.done && <ArrowRight className="size-4" />}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {canAny(PERMISSIONS.EVENT_VIEW) && (
          <Panel title="Upcoming events" to={`/o/${org.slug}/events`} cta="View all">
            {events.isPending && <Skeleton className="h-44 rounded-xl" />}
            {events.data && upcoming.length === 0 && <div className="rounded-xl border bg-card shadow-sm"><EmptyState title="No events yet">Events you create for {org.name} will appear here, along with what needs attention on each.</EmptyState></div>}
            {upcoming.length > 0 && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">{upcoming.map((e) => <EventCard key={e.id} event={e} to={`/o/${org.slug}/events/${e.id}`} />)}</div>}
          </Panel>
        )}

        {can(PERMISSIONS.AUDIT_VIEW) && (
          <Panel title="Recent activity" to={`/o/${org.slug}/activity`}>
            {activity.isPending ? <Skeleton className="h-44 rounded-xl" /> : (activity.data?.items.length ?? 0) === 0
              ? <p className="rounded-xl border bg-card px-4 py-6 text-center text-sm text-muted-foreground">Nothing yet. Changes made in this workspace are listed here.</p>
              : (
                <ul className="divide-y rounded-xl border bg-card shadow-sm">
                  {activity.data!.items.slice(0, 6).map((a) => (
                    <li key={a.id} className="px-4 py-3">
                      <p className="truncate text-sm font-medium capitalize">{sentence(a.action)}</p>
                      <p className="truncate text-xs text-muted-foreground">{a.actor ? a.actor.name : 'Public visitor / system'}{a.eventName && ` · ${a.eventName}`} · {formatDateTime(a.createdAt)}</p>
                    </li>
                  ))}
                </ul>
              )}
          </Panel>
        )}
      </div>
    </div>
  );
}
