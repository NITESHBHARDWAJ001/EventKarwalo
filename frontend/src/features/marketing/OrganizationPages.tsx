import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Globe, MapPin, Search } from 'lucide-react';
import { ApiError, api } from '@/api/client';
import { EmptyState, ErrorState } from '@/components/states';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { EventCard, isUpcoming, type PublicEventCard } from './EventCard';
import { PageHero } from './PublicLayout';

interface OrgProfile { name: string; slug: string; type: string; logoUrl: string | null; description: string | null; website: string | null; city: string | null }
interface OrgListItem extends OrgProfile { eventCount: number; upcomingCount: number }

const TYPE_LABEL: Record<string, string> = {
  COLLEGE: 'College', UNIVERSITY: 'University', COMPANY: 'Company', EVENT_COMPANY: 'Event company', NGO: 'NGO', COMMUNITY: 'Community', INDIVIDUAL: 'Individual',
};

function OrgLogo({ org, className }: { org: Pick<OrgProfile, 'name' | 'logoUrl'>; className?: string }) {
  return org.logoUrl
    ? <img src={org.logoUrl} alt="" className={cn('shrink-0 rounded-xl object-cover', className)} />
    : <span className={cn('grid shrink-0 place-items-center rounded-xl bg-ek-secondary font-heading font-semibold text-white', className)}>{org.name.charAt(0)}</span>;
}

export function OrganizationsDirectoryPage() {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const { data, isPending, isError, refetch, isPlaceholderData } = useQuery({
    queryKey: ['public-orgs', q],
    queryFn: () => api<{ organizations: OrgListItem[] }>(`/public/organizations${q ? `?q=${encodeURIComponent(q)}` : ''}`, { skipRefresh: true }).then((r) => r.organizations),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHero eyebrow="Organizations" title="Who is hosting events.">Colleges, companies, NGOs and communities with public events on Event Karwalo.</PageHero>
      <section className="mx-auto max-w-6xl px-5 py-10">
        <form className="relative w-full max-w-sm" onSubmit={(e) => { e.preventDefault(); setQ(text.trim()); }} role="search">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <input
            aria-label="Search organizations" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by name or city"
            className="h-9 w-full rounded-lg border border-input bg-transparent pr-3 pl-9 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </form>
        <div className="mt-8">
          {isPending && <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 rounded-xl" />)}</div>}
          {isError && <ErrorState message="We couldn't load organizations. Please try again." onRetry={() => void refetch()} />}
          {data && data.length === 0 && <EmptyState title="No organizations found">{q ? 'Try a different search.' : 'Organizations appear here once they publish an event.'}</EmptyState>}
          {data && data.length > 0 && (
            <ul className={cn('grid gap-5 sm:grid-cols-2 lg:grid-cols-3', isPlaceholderData && 'opacity-60')}>
              {data.map((o) => (
                <li key={o.slug}>
                  <Link to={`/organizations/${o.slug}`} className="group flex h-full gap-4 rounded-xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
                    <OrgLogo org={o} className="size-14 text-xl" />
                    <div className="min-w-0">
                      <h2 className="font-semibold group-hover:text-primary">{o.name}</h2>
                      <p className="text-xs text-muted-foreground">{TYPE_LABEL[o.type] ?? o.type}{o.city && ` · ${o.city}`}</p>
                      {o.description && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{o.description}</p>}
                      <p className="mt-3 text-xs font-medium">
                        {o.upcomingCount > 0 ? <span className="text-primary">{o.upcomingCount} upcoming</span> : <span className="text-muted-foreground">No upcoming events</span>}
                        <span className="text-muted-foreground"> · {o.eventCount} total</span>
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}

export function OrganizationProfilePage() {
  const { slug = '' } = useParams();
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['public-org', slug],
    queryFn: () => api<{ organization: OrgProfile; events: PublicEventCard[] }>(`/public/organizations/${slug}`, { skipRefresh: true }),
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2,
  });

  if (isPending) return <div className="mx-auto max-w-6xl px-5 py-16"><Skeleton className="h-40 rounded-xl" /></div>;
  if (isError) {
    return error instanceof ApiError && error.status === 404
      ? <div className="px-5 py-10"><EmptyState title="Organization not found" action={<Link to="/organizations" className="text-sm font-medium text-primary hover:underline">Browse organizations</Link>}>It may not have any public events yet, or the link may be wrong.</EmptyState></div>
      : <ErrorState message="We couldn't load this page. Please try again." onRetry={() => void refetch()} />;
  }

  const { organization: o, events } = data;
  const upcoming = events.filter(isUpcoming).sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''));
  const past = events.filter((e) => !isUpcoming(e));

  return (
    <>
      <section className="border-b bg-muted/40">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-6 px-5 py-12">
          <OrgLogo org={o} className="size-20 text-3xl" />
          <div className="min-w-0 flex-1 basis-64">
            <Link to="/organizations" className="text-xs text-muted-foreground hover:text-foreground">← All organizations</Link>
            <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight sm:text-4xl">{o.name}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span>{TYPE_LABEL[o.type] ?? o.type}</span>
              {o.city && <span className="flex items-center gap-1"><MapPin className="size-3.5" />{o.city}</span>}
              {o.website && <a href={o.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-primary hover:underline"><Globe className="size-3.5" />Website</a>}
            </p>
            {o.description && <p className="mt-3 max-w-2xl text-muted-foreground">{o.description}</p>}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl space-y-12 px-5 py-12">
        <div>
          <h2 className="font-heading text-2xl font-semibold">Upcoming events</h2>
          {upcoming.length === 0
            ? <p className="mt-3 text-sm text-muted-foreground">Nothing scheduled right now.</p>
            : <ul className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{upcoming.map((e) => <li key={e.slug}><EventCard e={e} showOrganizer={false} /></li>)}</ul>}
        </div>
        {past.length > 0 && (
          <div>
            <h2 className="font-heading text-2xl font-semibold">Past events</h2>
            <ul className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{past.map((e) => <li key={e.slug}><EventCard e={e} showOrganizer={false} /></li>)}</ul>
          </div>
        )}
      </section>
    </>
  );
}
