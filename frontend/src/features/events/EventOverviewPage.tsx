import { Link, useLocation, useParams } from 'react-router-dom';
import { Check, Circle, Clock, ListChecks } from 'lucide-react';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { useSchedule } from '@/features/schedule/schedule.api';
import { useTasks } from '@/features/tasks/tasks.api';
import { useEvent } from './events.api';
import { EVENT_MODULES } from './events.constants';

const timeFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** "Is my event ready?" and "what needs attention?" — derived from real event state, not decoration. */
export function EventOverviewPage() {
  const setupWarning = (useLocation().state as { setupWarning?: string } | null)?.setupWarning;
  const { eventId = '' } = useParams();
  const { org, can, assignedOnly } = useOrg();
  const { data } = useEvent(org.id, eventId);

  const scheduleOn = Boolean(data?.features.schedule_enabled) && can(PERMISSIONS.SCHEDULE_VIEW, eventId);
  const tasksOn = Boolean(data?.features.tasks_enabled) && can(PERMISSIONS.TASK_VIEW, eventId);
  const schedule = useSchedule(org.id, eventId, scheduleOn);
  const tasks = useTasks(org.id, eventId, { mine: false, q: '' }, tasksOn);

  if (!data) return null;
  const { event, features } = data;
  const base = `/o/${org.slug}/events/${event.id}`;
  const canEdit = can(PERMISSIONS.EVENT_UPDATE, eventId);
  const enabled = EVENT_MODULES.filter((m) => features[m.flag]);
  const onlyMine = assignedOnly(PERMISSIONS.TASK_VIEW, eventId);

  const scheduled = schedule.data?.items.filter((i) => i.startsAt) ?? [];
  const upNext = [...scheduled].filter((i) => new Date(i.endsAt!) > new Date()).sort((a, b) => a.startsAt!.localeCompare(b.startsAt!)).slice(0, 4);

  const open = (tasks.data ?? []).filter((t) => t.status !== 'COMPLETED');
  const overdue = open.filter((t) => t.dueAt && new Date(t.dueAt) < new Date());
  const blocked = open.filter((t) => t.status === 'BLOCKED');
  const unassigned = open.filter((t) => t.assignees.length === 0);

  const checklist = [
    { done: Boolean(event.startsAt && event.location), label: 'Set the date and venue', to: `${base}/settings` },
    { done: event._count.subEvents > 0, label: 'Add sub-events or sessions', to: `${base}/structure` },
    ...(scheduleOn ? [{ done: scheduled.length > 0, label: 'Give sessions a time and a room', to: `${base}/schedule` }] : []),
    ...(tasksOn && !onlyMine ? [{ done: (tasks.data ?? []).length > 0, label: 'Plan the work as tasks', to: `${base}/tasks` }] : []),
    { done: enabled.length > 0, label: 'Choose the modules you need', to: `${base}/settings` },
    { done: event.status !== 'DRAFT', label: 'Publish the event', to: `${base}/settings` },
  ];
  const doneCount = checklist.filter((c) => c.done).length;
  const showChecklist = canEdit;

  return (
    <div className="space-y-6">
      {setupWarning && <p role="status" className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm">{setupWarning}</p>}
      {(tasksOn || scheduleOn) && (
        <div className="grid gap-6 lg:grid-cols-2">
          {scheduleOn && (
            <section className="rounded-xl border bg-card p-6 shadow-sm">
              <div className="flex items-baseline justify-between">
                <h2 className="flex items-center gap-2 text-lg font-semibold"><Clock className="size-4 text-muted-foreground" />Up next</h2>
                <Link to={`${base}/schedule`} className="text-sm font-medium text-primary hover:underline">Full schedule</Link>
              </div>
              {schedule.isPending ? <p className="mt-4 text-sm text-muted-foreground">Loading…</p>
                : upNext.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">Nothing scheduled yet.</p>
                : (
                  <ul className="mt-4 divide-y">
                    {upNext.map((i) => (
                      <li key={i.id} className="flex items-start gap-3 py-2.5">
                        <span className="w-32 shrink-0 text-xs text-muted-foreground tabular-nums">{timeFmt.format(new Date(i.startsAt!))}</span>
                        <span className="min-w-0 text-sm"><span className="block font-medium">{i.name}</span><span className="block truncate text-xs text-muted-foreground">{i.location ?? 'No room set'}</span></span>
                      </li>
                    ))}
                  </ul>
                )}
            </section>
          )}

          {tasksOn && (
            <section className="rounded-xl border bg-card p-6 shadow-sm">
              <div className="flex items-baseline justify-between">
                <h2 className="flex items-center gap-2 text-lg font-semibold"><ListChecks className="size-4 text-muted-foreground" />{onlyMine ? 'My tasks' : 'Needs attention'}</h2>
                <Link to={`${base}/tasks`} className="text-sm font-medium text-primary hover:underline">{onlyMine ? 'Open my tasks' : 'All tasks'}</Link>
              </div>
              {tasks.isPending ? <p className="mt-4 text-sm text-muted-foreground">Loading…</p> : onlyMine ? (
                open.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">You're all caught up.</p> : (
                  <ul className="mt-4 divide-y">
                    {open.slice(0, 4).map((t) => (
                      <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                        <span className="font-medium">{t.title}</span>
                        <span className={cn('text-xs', t.dueAt && new Date(t.dueAt) < new Date() ? 'text-destructive' : 'text-muted-foreground')}>{t.dueAt ? `Due ${new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(t.dueAt))}` : 'No due date'}</span>
                      </li>
                    ))}
                  </ul>
                )
              ) : (
                <dl className="mt-4 grid grid-cols-2 gap-3">
                  {[['Open', open.length, ''], ['Overdue', overdue.length, overdue.length ? 'text-destructive' : ''], ['Blocked', blocked.length, blocked.length ? 'text-warning' : ''], ['Unassigned', unassigned.length, '']].map(([label, n, tone]) => (
                    <div key={label as string} className="rounded-lg bg-muted/60 px-3 py-2.5">
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className={cn('font-heading text-2xl font-semibold tabular-nums', tone as string)}>{n as number}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        {showChecklist && (
          <section className="rounded-xl border bg-card p-6 shadow-sm">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xl font-semibold">{doneCount === checklist.length ? 'Your event is ready' : 'Getting ready'}</h2>
              <span className="text-sm text-muted-foreground tabular-nums">{doneCount} of {checklist.length}</span>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={doneCount} aria-valuemin={0} aria-valuemax={checklist.length}>
              <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${(doneCount / checklist.length) * 100}%` }} />
            </div>
            <ul className="mt-5 divide-y">
              {checklist.map((c) => (
                <li key={c.label} className="flex items-center gap-3 py-3">
                  <span className={cn('grid size-6 shrink-0 place-items-center rounded-full', c.done ? 'bg-success/15 text-success' : 'text-muted-foreground')}>
                    {c.done ? <Check className="size-3.5" /> : <Circle className="size-4" />}
                  </span>
                  <span className={cn('flex-1 text-sm', c.done && 'text-muted-foreground line-through')}>{c.label}</span>
                  {!c.done && <Link to={c.to} className="text-sm font-medium text-primary hover:underline">Do it</Link>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className={cn('space-y-6', !showChecklist && 'lg:col-span-2 lg:grid lg:grid-cols-2 lg:gap-6 lg:space-y-0')}>
          <div className="rounded-xl border bg-card p-6 shadow-sm">
            <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">About</h2>
            <p className="mt-3 text-sm leading-relaxed whitespace-pre-line">{event.description ?? 'No description yet.'}</p>
            {event.expectedParticipants && (
              <p className="mt-4 text-sm text-muted-foreground">Expecting about <span className="font-medium text-foreground tabular-nums">{event.expectedParticipants.toLocaleString('en-IN')}</span> people</p>
            )}
          </div>
          <div className="rounded-xl border bg-card p-6 shadow-sm">
            <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Active modules</h2>
            {enabled.length === 0
              ? <p className="mt-3 text-sm text-muted-foreground">No modules turned on.</p>
              : <div className="mt-3 flex flex-wrap gap-1.5">{enabled.map((m) => <span key={m.flag} className="rounded-md bg-muted px-2 py-1 text-xs">{m.label}</span>)}</div>}
          </div>
        </section>
      </div>
    </div>
  );
}
