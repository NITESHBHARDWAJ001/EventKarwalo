import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Can } from '@/components/Can';
import { EmptyState, ErrorState, PermissionDenied } from '@/components/states';
import { Skeleton } from '@/components/ui/skeleton';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { useEvents } from './events.api';
import { EventCard } from './EventCard';

export function EventsPage() {
  const { org, canAny, can } = useOrg();
  const { data, isPending, isError, error, refetch } = useEvents(org.id);

  if (!canAny(PERMISSIONS.EVENT_VIEW)) return <PermissionDenied />;

  const newEvent = (
    <Button render={<Link to="new" />} nativeButton={false}><Plus /> New event</Button>
  );

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Events</h1>
          <p className="mt-1 text-sm text-muted-foreground">Everything {org.name} is organizing.</p>
        </div>
        <Can permission={PERMISSIONS.EVENT_CREATE}>{newEvent}</Can>
      </div>

      <div className="mt-8">
        {isPending && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-44 rounded-xl" />)}
          </div>
        )}
        {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
        {data?.length === 0 && (
          <div className="rounded-xl border bg-card shadow-sm">
            <EmptyState
              title="No events yet"
              action={can(PERMISSIONS.EVENT_CREATE) ? newEvent : undefined}
            >
              {can(PERMISSIONS.EVENT_CREATE)
                ? 'Create your first event — it takes about a minute.'
                : 'Events you are part of will show up here.'}
            </EmptyState>
          </div>
        )}
        {data && data.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.map((e) => <EventCard key={e.id} event={e} to={`${e.id}`} />)}
          </div>
        )}
      </div>
    </div>
  );
}
