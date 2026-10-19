import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useBookingDetail } from '@/features/vendors/extras.api';
import { rupees } from '@/features/vendors/vendor-ui';
import { QuoteView } from '@/features/quotes/QuoteView';
import { BookingCard } from './BookingCard';
import { useBookings } from './bookings.api';

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const dateOnly = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

/** One booking: the card with its actions, the steps so far, and a receipt once money has moved. Same page for both sides. */
export function BookingDetailPage() {
  const { id = '' } = useParams();
  const vendorSide = useLocation().pathname.startsWith('/vendor');
  const q = useBookingDetail(id);
  const list = useBookings(vendorSide ? 'vendor' : 'customer');

  const back = vendorSide ? '/vendor/bookings' : '/bookings';
  const wrap = (children: React.ReactNode) => (
    <div className={vendorSide ? 'max-w-3xl' : 'max-w-3xl'}>
      <Link to={back} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground print:hidden"><ArrowLeft className="size-4" />All bookings</Link>
      {children}
    </div>
  );

  if (q.isPending) return wrap(<div className="space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-40 rounded-xl" /></div>);
  if (q.isError) {
    const notFound = (q.error as { status?: number }).status === 404;
    return wrap(notFound
      ? <div className="rounded-xl border border-dashed p-8 text-center"><h1 className="font-semibold">We couldn't find that booking</h1><p className="mt-1 text-sm text-muted-foreground">It may belong to someone else, or the link is old.</p></div>
      : <ErrorState message="We couldn't load this booking." onRetry={() => void q.refetch()} />);
  }
  const { booking: b, timeline, receipt, payments, payout } = q.data;
  const live = list.data?.bookings.find((x) => x.id === b.id) ?? b; // the list is kept fresh and carries the action state
  return wrap(
    <div className="space-y-8">
      <h1 className="font-heading text-3xl font-semibold print:hidden">{b.title}</h1>
      <div className="print:hidden"><BookingCard b={live} hideLink payments={list.data?.payments ?? { open: true, test: false }} /></div>

      {b.details && (
        <section className="print:hidden">
          <h2 className="mb-3 font-semibold">What was agreed</h2>
          <div className="rounded-xl border bg-card p-4"><QuoteView details={b.details} amount={b.amount} eventDate={b.eventDate} showPlan={false} /></div>
        </section>
      )}

      <section className="print:hidden">
        <h2 className="mb-3 font-semibold">What happened</h2>
        {timeline.length === 0 ? <p className="text-sm text-muted-foreground">Nothing yet.</p> : (
          <ol className="relative space-y-4 border-l pl-5">
            {timeline.map((t, i) => (
              <li key={i} className="relative text-sm">
                <span className="absolute -left-[1.6rem] top-1.5 size-2.5 rounded-full border-2 border-background bg-primary" />
                <span className="font-medium">{t.label}</span><span className="block text-xs text-muted-foreground">{when(t.at)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {payout && (
        <section className="rounded-xl border bg-card p-4 text-sm print:hidden">
          <h2 className="mb-1 font-semibold">Your payout</h2>
          {rupees(payout.amount)} · {payout.status === 'PAID' ? `sent${payout.paidAt ? ` on ${dateOnly(payout.paidAt)}` : ''}${payout.reference ? `, ref ${payout.reference}` : ''}` : 'on its way'}
        </section>
      )}
      {payments && payments.length > 0 && (
        <section className="print:hidden">
          <h2 className="mb-2 font-semibold">Payments</h2>
          <ul className="divide-y rounded-xl border bg-card text-sm">
            {payments.map((p, i) => (
              <li key={p.id ?? i} className="flex flex-wrap justify-between gap-x-4 px-4 py-2.5">
                <span>{p.installment?.label ?? 'Payment'} <span className="text-muted-foreground">· {when(p.createdAt)}</span></span>
                <span>{rupees(p.amount)} · {p.status === 'PARTIALLY_REFUNDED' ? `${rupees(p.refundedAmount ?? 0)} refunded` : p.status.toLowerCase().replace('_', ' ')}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {receipt && (
        <section className="rounded-xl border bg-card p-6 shadow-sm print:border-0 print:shadow-none" aria-label="Receipt">
          <div className="flex items-start justify-between gap-3">
            <div><h2 className="font-heading text-xl font-semibold">Receipt</h2><p className="text-sm text-muted-foreground">No. {receipt.number}</p></div>
            <Button variant="outline" size="sm" className="print:hidden" onClick={() => window.print()}><Printer />Print or save</Button>
          </div>
          <dl className="mt-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">Customer</dt><dd className="font-medium">{receipt.customer}</dd></div>
            <div><dt className="text-muted-foreground">Vendor</dt><dd className="font-medium">{receipt.vendor}</dd></div>
            <div><dt className="text-muted-foreground">For</dt><dd className="font-medium">{receipt.title}</dd></div>
            <div><dt className="text-muted-foreground">Event date</dt><dd className="font-medium">{dateOnly(receipt.eventDate)}</dd></div>
            <div><dt className="text-muted-foreground">Paid on</dt><dd className="font-medium">{receipt.paidAt ? dateOnly(receipt.paidAt) : '-'}</dd></div>
            <div><dt className="text-muted-foreground">Price</dt><dd className="font-medium">{rupees(receipt.amount)}</dd></div>
            {receipt.paid != null && <div><dt className="text-muted-foreground">Paid so far</dt><dd className="font-medium">{rupees(receipt.paid)}{receipt.refunded && ' (after refunds)'}</dd></div>}
            {receipt.platformFee != null && receipt.youReceive != null && (
              <>
                <div><dt className="text-muted-foreground">Platform fee</dt><dd className="font-medium">{rupees(receipt.platformFee)}</dd></div>
                <div><dt className="text-muted-foreground">You receive</dt><dd className="font-medium">{rupees(receipt.youReceive)}</dd></div>
              </>
            )}
          </dl>
          <p className="mt-5 text-xs text-muted-foreground">Paid through Event Karwalo. This is a record of your payment, not a tax invoice.</p>
        </section>
      )}
    </div>,
  );
}
