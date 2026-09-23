import { Link } from 'react-router-dom';
import { CalendarDays, MapPin } from 'lucide-react';
import { formatDateRange } from '@/utils/format';

export interface PublicEventCard {
  name: string; slug: string; category: string | null; startsAt: string | null; endsAt: string | null; location: string | null;
  coverImageUrl: string | null; status: string; organizer: { name: string; slug: string; logoUrl: string | null };
}

/** One public event in a listing. Used by the events directory and organization profiles. */
export function EventCard({ e, showOrganizer = true }: { e: PublicEventCard; showOrganizer?: boolean }) {
  return (
    <Link to={`/e/${e.slug}`} className="group block h-full overflow-hidden rounded-xl border bg-card shadow-sm transition-shadow hover:shadow-md">
      <div className="grid aspect-[16/9] place-items-center bg-secondary/80 text-[var(--ek-secondary-fg)]">
        {e.coverImageUrl ? <img src={e.coverImageUrl} alt="" className="size-full object-cover" loading="lazy" /> : <span className="font-heading text-3xl font-semibold opacity-80">{e.name.charAt(0)}</span>}
      </div>
      <div className="p-4">
        {e.category && <p className="text-xs font-semibold tracking-wide text-primary uppercase">{e.category}</p>}
        <h2 className="mt-1 font-semibold group-hover:text-primary">{e.name}</h2>
        {showOrganizer && <p className="mt-0.5 text-xs text-muted-foreground">by {e.organizer.name}</p>}
        <div className="mt-3 space-y-1 text-sm text-muted-foreground">
          {e.startsAt && <p className="flex items-center gap-2"><CalendarDays className="size-4 shrink-0" />{formatDateRange(e.startsAt, e.endsAt)}</p>}
          {e.location && <p className="flex items-center gap-2"><MapPin className="size-4 shrink-0" /><span className="min-w-0 truncate">{e.location}</span></p>}
        </div>
      </div>
    </Link>
  );
}

export const isUpcoming = (e: { startsAt: string | null; endsAt: string | null }) => {
  const end = e.endsAt ?? e.startsAt;
  return !end || new Date(end) >= new Date();
};
