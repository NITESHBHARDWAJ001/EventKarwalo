import { Link } from 'react-router-dom';
import { CalendarDays, Layers, MapPin } from 'lucide-react';
import type { EventStatus, EventSummary } from '@/api/types';
import { Confetti } from '@/components/art/Art';
import { cn } from '@/lib/utils';
import { formatDateRange } from '@/utils/format';
import { STATUS_META } from './events.constants';

export function StatusBadge({ status, className, onDark }: { status: EventStatus; className?: string; onDark?: boolean }) {
  const m = STATUS_META[status];
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium', onDark ? 'bg-white/18 text-white backdrop-blur' : m.tone, className)}>
      {status === 'LIVE' && <span className="size-1.5 animate-pulse rounded-full bg-success" />}
      {m.label}
    </span>
  );
}

/** Each event gets its own colours, picked from its name, so a page of events is a page of different-looking cards. */
const COVERS = [['#ff7a45', '#ff4f8b'], ['#6c4bff', '#38bdf8'], ['#ffb020', '#ff7a45'], ['#14b88a', '#38bdf8'], ['#ff4f8b', '#6c4bff'], ['#38bdf8', '#6c4bff']] as const;
export function coverFor(name: string): readonly [string, string] {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COVERS[h % COVERS.length]!;
}

export function EventCard({ event, to }: { event: EventSummary; to: string }) {
  const dates = formatDateRange(event.startsAt, event.endsAt);
  const [a, b] = coverFor(event.name);
  return (
    <Link to={to} className="ek-card-lift group flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="relative h-28 overflow-hidden" style={{ background: `linear-gradient(135deg, ${a}, ${b})` }}>
        {event.coverImageUrl
          ? <img src={event.coverImageUrl} alt="" className="size-full object-cover" loading="lazy" />
          : (
            <>
              <span className="absolute -right-2 -bottom-6 font-display text-[7rem] leading-none font-extrabold text-white/20 select-none" aria-hidden>{event.name.charAt(0).toUpperCase()}</span>
              <Confetti className="absolute inset-0 h-full w-full opacity-70" />
            </>
          )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/25 to-transparent" />
        <StatusBadge status={event.status} onDark className="absolute top-3 right-3" />
        {event.category && <span className="absolute bottom-3 left-4 text-[11px] font-semibold tracking-wider text-white/90 uppercase drop-shadow">{event.category}</span>}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-display text-lg leading-snug font-bold group-hover:text-primary">{event.name}</h3>
        <dl className="mt-4 space-y-1.5 text-sm text-muted-foreground">
          <div className="flex items-center gap-2"><CalendarDays className="size-4 shrink-0 text-primary" /><dd>{dates ?? 'Date not set'}</dd></div>
          <div className="flex items-center gap-2"><MapPin className="size-4 shrink-0 text-ek-violet" /><dd className="truncate">{event.location ?? 'Venue not set'}</dd></div>
          <div className="flex items-center gap-2"><Layers className="size-4 shrink-0 text-ek-mint" /><dd>{event._count.subEvents} {event._count.subEvents === 1 ? 'item' : 'items'} in structure</dd></div>
        </dl>
      </div>
    </Link>
  );
}
