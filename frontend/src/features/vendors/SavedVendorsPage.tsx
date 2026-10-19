import { Link } from 'react-router-dom';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useSavedVendors } from './extras.api';
import { VendorCard } from './vendor-ui';

/** A person's shortlist. Private to them. */
export function SavedVendorsPage() {
  const { data, isPending, isError, refetch } = useSavedVendors();
  return (
    <div className="max-w-6xl">
      <h1 className="font-heading text-3xl font-semibold">Saved vendors</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">Your shortlist. Only you can see it. Vendors that are no longer listed drop off.</p>
      {isPending && <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <li key={i}><Skeleton className="h-64 rounded-xl" /></li>)}</ul>}
      {isError && <ErrorState message="We couldn't load your saved vendors." onRetry={() => void refetch()} />}
      {data && (data.length === 0
        ? <EmptyState art="saved" title="Nothing saved yet" action={<Button render={<Link to="/vendors" />} nativeButton={false}>Browse vendors</Button>}>Tap the heart on a vendor to keep them here while you compare.</EmptyState>
        : <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{data.map((v) => <li key={v.slug}><VendorCard v={v} /></li>)}</ul>)}
    </div>
  );
}
