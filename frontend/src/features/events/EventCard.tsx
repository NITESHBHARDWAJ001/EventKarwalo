import { Link } from 'react-router-dom';
import { CalendarDays, Layers, MapPin } from 'lucide-react';
import type { EventStatus, EventSummary } from '@/api/types';
import { cn } from '@/lib/utils';
import { formatDateRange } from '@/utils/format';
import { STATUS_META } from './events.constants';

export function StatusBadge({ status, className }: { status: EventStatus; className?: string }) {
  const m = STATUS_META[status];
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium', m.tone, className)}>
      {status === 'LIVE' && <span className="size-1.5 animate-pulse rounded-full bg-success" />}
      {m.label}
    </span>
  );
}

export function EventCard({ event, to }: { event: EventSummary; to: string }) {
  const dates = formatDateRange(event.startsAt, event.endsAt);
  return (
    <Link
      to={to}
      className="group flex flex-col rounded-xl border bg-card p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-heading text-xl leading-snug font-semibold">{event.name}</h3>
        <StatusBadge status={event.status} />
      </div>
      {event.category && <p className="mt-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{event.category}</p>}
      <dl className="mt-5 space-y-1.5 text-sm text-muted-foreground">
        <div className="flex items-center gap-2"><CalendarDays className="size-4 shrink-0" /><dd>{dates ?? 'Date not set'}</dd></div>
        <div className="flex items-center gap-2"><MapPin className="size-4 shrink-0" /><dd className="truncate">{event.location ?? 'Venue not set'}</dd></div>
        <div className="flex items-center gap-2"><Layers className="size-4 shrink-0" /><dd>{event._count.subEvents} {event._count.subEvents === 1 ? 'item' : 'items'} in structure</dd></div>
      </dl>
    </Link>
  );
}
