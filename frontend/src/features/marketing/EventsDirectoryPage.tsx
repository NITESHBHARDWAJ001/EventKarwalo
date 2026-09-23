import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { api } from '@/api/client';
import { EmptyState, ErrorState } from '@/components/states';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { EventCard, type PublicEventCard } from './EventCard';
import { PageHero } from './PublicLayout';

type When = 'upcoming' | 'past' | 'all';

const useDirectory = (q: string, when: When) =>
  useQuery({
    queryKey: ['public-directory', q, when],
    queryFn: () => api<{ events: PublicEventCard[] }>(`/public/events?when=${when}${q ? `&q=${encodeURIComponent(q)}` : ''}`, { skipRefresh: true }).then((r) => r.events),
    placeholderData: keepPreviousData,
  });

export function EventsDirectoryPage() {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [when, setWhen] = useState<When>('upcoming');
  const { data, isPending, isError, refetch, isPlaceholderData } = useDirectory(q, when);

  return (
    <>
      <PageHero eyebrow="Events" title="Find an event." >Public events from organizations on Event Karwalo. Open one to see the schedule and register.</PageHero>
      <section className="mx-auto max-w-6xl px-5 py-10">
        <div className="flex flex-wrap items-center gap-3">
          <form className="relative w-full max-w-sm" onSubmit={(e) => { e.preventDefault(); setQ(text.trim()); }} role="search">
            <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
            <input
              aria-label="Search events" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by name, place or type"
              className="h-9 w-full rounded-lg border border-input bg-transparent pr-3 pl-9 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </form>
          <div className="flex rounded-lg border p-0.5" role="tablist" aria-label="When">
            {(['upcoming', 'past', 'all'] as const).map((w) => (
              <button key={w} role="tab" aria-selected={when === w} onClick={() => setWhen(w)} className={cn('rounded-md px-3 py-1 text-sm capitalize', when === w ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>{w}</button>
            ))}
          </div>
        </div>

        <div className="mt-8">
          {isPending && <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-64 rounded-xl" />)}</div>}
          {isError && <ErrorState message="We couldn't load events. Please try again." onRetry={() => void refetch()} />}
          {data && data.length === 0 && <EmptyState title="No events found">{q ? 'Try a different search.' : 'Nothing is listed here yet. Check back soon.'}</EmptyState>}
          {data && data.length > 0 && (
            <ul className={cn('grid gap-5 sm:grid-cols-2 lg:grid-cols-3', isPlaceholderData && 'opacity-60')}>
              {data.map((e) => (
                <li key={e.slug}><EventCard e={e} /></li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}
