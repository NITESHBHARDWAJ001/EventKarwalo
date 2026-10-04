import { Link } from 'react-router-dom';
import { EmptyState, ErrorState } from '@/components/states';
import { Skeleton } from '@/components/ui/skeleton';
import { BookingCard } from './BookingCard';
import { useBookings, type BookingRole } from './bookings.api';

function BookingList({ as }: { as: BookingRole }) {
  const { data, isPending, isError, refetch } = useBookings(as);
  if (isPending) return <div className="space-y-3">{[0, 1].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}</div>;
  if (isError) return <ErrorState message="We couldn't load your bookings." onRetry={() => void refetch()} />;
  if (data.bookings.length === 0) {
    return as === 'customer'
      ? <EmptyState title="No bookings yet">When you accept a vendor's offer or choose a bid, the booking appears here. <Link to="/vendors" className="font-medium text-primary hover:underline">Browse vendors</Link></EmptyState>
      : <EmptyState title="No bookings yet">Offers you send from a chat, and bids that customers accept, show up here.</EmptyState>;
  }
  const active = data.bookings.filter((b) => ['OFFERED', 'AWAITING_PAYMENT', 'PAID', 'DISPUTED'].includes(b.status));
  const past = data.bookings.filter((b) => !active.includes(b));
  return (
    <div className="space-y-8">
      {data.payments.test && data.payments.open && <p className="rounded-md bg-warning/10 px-3 py-2 text-sm">Payments are in test mode: no real money moves.</p>}
      {active.length > 0 && <section><h2 className="mb-3 font-semibold">In progress</h2><ul className="space-y-3">{active.map((b) => <li key={b.id}><BookingCard b={b} payments={data.payments} /></li>)}</ul></section>}
      {past.length > 0 && <section><h2 className="mb-3 font-semibold">Past</h2><ul className="space-y-3">{past.map((b) => <li key={b.id}><BookingCard b={b} payments={data.payments} compact /></li>)}</ul></section>}
    </div>
  );
}

export function CustomerBookingsPage() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-8">
      <h1 className="font-heading text-3xl font-semibold">My bookings</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">Everything you have agreed with vendors. Pay here, and your money is held until the work is done.</p>
      <BookingList as="customer" />
    </div>
  );
}

export function VendorBookingsPage() {
  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl font-semibold">Bookings</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">Jobs you have been offered or booked for. Paid jobs are released to you once the customer confirms, minus the platform fee.</p>
      <BookingList as="vendor" />
    </div>
  );
}
