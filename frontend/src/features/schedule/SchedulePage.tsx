import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertTriangle, CalendarClock, LayoutGrid, List } from 'lucide-react';
import { EmptyState, ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { KIND_LABEL } from '@/features/events/events.constants';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { toLocalInput } from '@/utils/format';
import { SlotDialog } from './SlotDialog';
import { useSchedule, type Conflict, type ScheduleItem } from './schedule.api';

const HOUR_PX = 60;
const dayKey = (iso: string) => toLocalInput(iso).slice(0, 10);
const dayLabel = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const minutesOf = (iso: string) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'am' : 'pm'}`;

const KIND_TONE: Record<ScheduleItem['kind'], string> = {
  SUB_EVENT: 'border-l-ek-secondary bg-ek-secondary/10',
  SESSION: 'border-l-info bg-info/10',
  ROUND: 'border-l-ek-accent bg-ek-accent/15',
  ACTIVITY: 'border-l-success bg-success/10',
};

// Literal class names (Tailwind only generates classes it can see in the source).
const KIND_BAR: Record<ScheduleItem['kind'], string> = {
  SUB_EVENT: 'bg-ek-secondary', SESSION: 'bg-info', ROUND: 'bg-ek-accent', ACTIVITY: 'bg-success',
};

const peopleLine = (i: ScheduleItem) =>
  [...i.people.speaker, ...i.people.judge, ...i.people.host].map((p) => p.name).join(', ');

function describeConflict(c: Conflict, byId: Map<string, ScheduleItem>): string {
  const a = byId.get(c.a)?.name ?? 'An item';
  const b = byId.get(c.b)?.name ?? 'another item';
  if (c.type === 'room') return `${a} and ${b} are both in ${c.subject} at the same time.`;
  const who = [...(byId.get(c.a)?.people.speaker ?? []), ...(byId.get(c.a)?.people.judge ?? []), ...(byId.get(c.a)?.people.host ?? []), ...(byId.get(c.a)?.people.volunteer ?? [])].find((p) => p.id === c.subject)?.name ?? 'Someone';
  return `${who} is booked on ${a} and ${b} at the same time.`;
}

function RoomsGrid({ items, conflicted, onOpen }: { items: ScheduleItem[]; conflicted: Set<string>; onOpen: (i: ScheduleItem) => void }) {
  const rooms = useMemo(() => {
    const order: string[] = [];
    for (const i of [...items].sort((a, b) => a.startsAt!.localeCompare(b.startsAt!))) {
      const r = i.location?.trim() || 'No room set';
      if (!order.includes(r)) order.push(r);
    }
    return order;
  }, [items]);

  const startHour = Math.min(8, Math.floor(Math.min(...items.map((i) => minutesOf(i.startsAt!))) / 60));
  const endHour = Math.max(18, Math.ceil(Math.max(...items.map((i) => minutesOf(i.endsAt!))) / 60));
  const hours = Array.from({ length: endHour - startHour }, (_, k) => startHour + k);
  const height = hours.length * HOUR_PX;

  return (
    <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
      <div className="grid min-w-max" style={{ gridTemplateColumns: `3.5rem repeat(${rooms.length}, minmax(11rem, 1fr))` }}>
        <div className="sticky left-0 z-10 border-b border-r bg-card" />
        {rooms.map((r) => <div key={r} className="border-b border-r px-3 py-2 text-xs font-semibold tracking-wide uppercase last:border-r-0">{r}</div>)}

        <div className="sticky left-0 z-10 border-r bg-card" style={{ height }}>
          {hours.map((h) => <div key={h} className="pr-2 text-right text-[11px] text-muted-foreground" style={{ height: HOUR_PX }}><span className="relative -top-2">{hourLabel(h)}</span></div>)}
        </div>
        {rooms.map((room) => (
          <div key={room} className="relative border-r last:border-r-0" style={{ height }}>
            {hours.map((h, k) => <div key={h} className="absolute inset-x-0 border-t border-dashed" style={{ top: k * HOUR_PX }} />)}
            {items.filter((i) => (i.location?.trim() || 'No room set') === room).map((i) => {
              const top = ((minutesOf(i.startsAt!) - startHour * 60) / 60) * HOUR_PX;
              const h = Math.max(30, ((minutesOf(i.endsAt!) - minutesOf(i.startsAt!)) / 60) * HOUR_PX - 3);
              const bad = conflicted.has(i.id);
              return (
                <button
                  key={i.id} onClick={() => onOpen(i)} style={{ top: top + 1, height: h }}
                  className={cn('absolute inset-x-1 overflow-hidden rounded-md border-l-4 px-2 py-1 text-left text-xs shadow-sm transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none', KIND_TONE[i.kind], bad && 'ring-2 ring-destructive')}
                  aria-label={`${i.name}, ${timeLabel(i.startsAt!)} to ${timeLabel(i.endsAt!)}${bad ? ', conflict' : ''}`}
                >
                  <span className="flex items-start gap-1 font-medium">{bad && <AlertTriangle className="mt-0.5 size-3 shrink-0 text-destructive" />}<span className="line-clamp-2">{i.name}</span></span>
                  <span className="block text-[11px] text-muted-foreground">{timeLabel(i.startsAt!)} – {timeLabel(i.endsAt!)}</span>
                  {h > 58 && peopleLine(i) && <span className="mt-0.5 block truncate text-[11px]">{peopleLine(i)}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function Agenda({ items, conflicted, onOpen }: { items: ScheduleItem[]; conflicted: Set<string>; onOpen: (i: ScheduleItem) => void }) {
  const sorted = [...items].sort((a, b) => a.startsAt!.localeCompare(b.startsAt!));
  return (
    <ol className="space-y-2">
      {sorted.map((i) => {
        const bad = conflicted.has(i.id);
        return (
          <li key={i.id}>
            <button onClick={() => onOpen(i)} className={cn('flex w-full gap-4 rounded-xl border bg-card p-3.5 text-left shadow-sm transition-colors hover:border-primary/40', bad && 'border-destructive/60')}>
              <span className="w-24 shrink-0 text-sm tabular-nums"><span className="block font-medium">{timeLabel(i.startsAt!)}</span><span className="text-xs text-muted-foreground">{timeLabel(i.endsAt!)}</span></span>
              <span className={cn('w-1 shrink-0 rounded-full', KIND_BAR[i.kind])} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 font-medium">{bad && <AlertTriangle className="size-4 text-destructive" />}{i.name}<span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-normal text-muted-foreground">{KIND_LABEL[i.kind]}</span></span>
                <span className="block text-sm text-muted-foreground">{i.location ?? 'No room set'}{peopleLine(i) ? ` · ${peopleLine(i)}` : ''}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function SchedulePage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const allowed = can(PERMISSIONS.SCHEDULE_VIEW, eventId);
  const canEdit = can(PERMISSIONS.SCHEDULE_UPDATE, eventId);
  const schedule = useSchedule(org.id, eventId, allowed);
  const [view, setView] = useState<'rooms' | 'agenda'>('rooms');
  const [dayChoice, setDayChoice] = useState<string | null>(null);
  const [open, setOpen] = useState<ScheduleItem | null>(null);

  const data = schedule.data;
  const derived = useMemo(() => {
    if (!data) return null;
    const hasChildren = new Set(data.items.map((i) => i.parentId).filter(Boolean));
    const scheduled = data.items.filter((i) => i.startsAt && i.endsAt);
    // Containers (a sub-event that has scheduled rounds inside) don't need their own slot.
    const unscheduled = data.items.filter((i) => !i.startsAt && !hasChildren.has(i.id));
    const days = [...new Set(scheduled.map((i) => dayKey(i.startsAt!)))].sort();
    const conflicted = new Set(data.conflicts.flatMap((c) => [c.a, c.b]));
    const rooms = [...new Set(data.items.map((i) => i.location?.trim()).filter((r): r is string => Boolean(r)))].sort();
    return { scheduled, unscheduled, days, conflicted, rooms, byId: new Map(data.items.map((i) => [i.id, i])) };
  }, [data]);

  if (!allowed) return <PermissionDenied />;
  if (schedule.isPending) return <ListSkeleton />;
  if (schedule.isError) return <ErrorState message={schedule.error.message} onRetry={() => void schedule.refetch()} />;
  const d = derived!;

  const day = dayChoice === 'unscheduled' ? 'unscheduled' : d.days.includes(dayChoice ?? '') ? dayChoice! : d.days[0] ?? 'unscheduled';
  const dayItems = d.scheduled.filter((i) => dayKey(i.startsAt!) === day);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Schedule</h2>
          <p className="mt-1 text-sm text-muted-foreground">When and where everything happens, and who is involved.</p>
        </div>
        {day !== 'unscheduled' && (
          <div className="inline-flex rounded-lg border p-0.5" role="group" aria-label="View">
            {([['rooms', 'Rooms', LayoutGrid], ['agenda', 'Agenda', List]] as const).map(([v, label, Icon]) => (
              <button key={v} aria-pressed={view === v} onClick={() => setView(v)}
                className={cn('inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm transition-colors', view === v ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:text-foreground')}>
                <Icon className="size-4" />{label}
              </button>
            ))}
          </div>
        )}
      </div>

      {data!.conflicts.length > 0 && (
        <div role="alert" className="mt-5 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <p className="flex items-center gap-2 font-medium text-destructive"><AlertTriangle className="size-4" />{data!.conflicts.length} scheduling {data!.conflicts.length === 1 ? 'conflict' : 'conflicts'}</p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-6">{data!.conflicts.map((c, i) => <li key={i}>{describeConflict(c, d.byId)}</li>)}</ul>
        </div>
      )}

      <div className="mt-5 flex flex-wrap gap-1.5" role="tablist" aria-label="Days">
        {d.days.map((k) => (
          <button key={k} role="tab" aria-selected={day === k} onClick={() => setDayChoice(k)}
            className={cn('rounded-full border px-3.5 py-1.5 text-sm transition-colors', day === k ? 'border-primary bg-primary/10 font-medium text-primary' : 'hover:bg-muted')}>{dayLabel(k)}</button>
        ))}
        <button role="tab" aria-selected={day === 'unscheduled'} onClick={() => setDayChoice('unscheduled')}
          className={cn('rounded-full border px-3.5 py-1.5 text-sm transition-colors', day === 'unscheduled' ? 'border-primary bg-primary/10 font-medium text-primary' : 'hover:bg-muted')}>
          Unscheduled{d.unscheduled.length > 0 && <span className="ml-1.5 rounded-full bg-muted px-1.5 text-xs tabular-nums">{d.unscheduled.length}</span>}
        </button>
      </div>

      <div className="mt-5">
        {day === 'unscheduled' ? (
          d.unscheduled.length === 0 ? (
            <div className="rounded-xl border bg-card shadow-sm"><EmptyState title="Everything has a time">Items without a time will wait here until you schedule them.</EmptyState></div>
          ) : (
            <ul className="space-y-2">
              {d.unscheduled.map((i) => (
                <li key={i.id} className="flex items-center gap-3 rounded-xl border bg-card p-3.5 shadow-sm">
                  <CalendarClock className="size-5 text-muted-foreground" />
                  <span className="flex-1"><span className="block font-medium">{i.name}</span><span className="text-xs text-muted-foreground">{KIND_LABEL[i.kind]}</span></span>
                  <Button size="sm" variant={canEdit ? 'default' : 'outline'} onClick={() => setOpen(i)}>{canEdit ? 'Schedule' : 'View'}</Button>
                </li>
              ))}
            </ul>
          )
        ) : d.scheduled.length === 0 ? (
          <div className="rounded-xl border bg-card shadow-sm"><EmptyState title="Nothing scheduled yet">{canEdit ? 'Open the Unscheduled tab to give items a time and a room.' : 'The schedule will appear here once it is published.'}</EmptyState></div>
        ) : view === 'rooms' ? (
          <RoomsGrid items={dayItems} conflicted={d.conflicted} onOpen={setOpen} />
        ) : (
          <Agenda items={dayItems} conflicted={d.conflicted} onOpen={setOpen} />
        )}
      </div>

      <SlotDialog eventId={eventId} item={open ? (d.byId.get(open.id) ?? open) : null} canEdit={canEdit} rooms={d.rooms} onOpenChange={(o) => !o && setOpen(null)} />
    </div>
  );
}
