import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, FlaskConical, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { fmtDate, fmtDateTime } from '@/features/requests/request-ui';
import { apiMessage, rupees } from '@/features/vendors/vendor-ui';
import { cn } from '@/lib/utils';
import { ReviewDialog } from '@/features/reviews/ReviewDialog';
import { Stars } from '@/features/reviews/Stars';
import { STATUS_TEXT, useCancelBooking, useComplete, useDispute, usePay, useRespond, useWithdrawOffer, type Booking, type PaymentsInfo } from './bookings.api';

const TONE: Record<Booking['status'], string> = {
  OFFERED: 'bg-warning/15 text-warning', AWAITING_PAYMENT: 'bg-warning/15 text-warning', PAID: 'bg-info/12 text-info', COMPLETED: 'bg-success/15 text-success',
  CANCELLED: 'bg-muted text-muted-foreground', DISPUTED: 'bg-destructive/10 text-destructive',
};

/** A small form asking for a reason, used for cancelling and disputing. */
function ReasonDialog({ title, description, confirm, required, destructive, pending, error, onClose, onSubmit }: {
  title: string; description: string; confirm: string; required: boolean; destructive?: boolean; pending: boolean; error: string | null; onClose: () => void; onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSubmit(reason.trim()); }}>
          <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
          <Textarea aria-label="Reason" autoFocus rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={required ? 'Say briefly why' : 'Reason (optional)'} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Back</Button>
            <Button type="submit" variant={destructive ? 'destructive' : 'default'} disabled={pending || (required && reason.trim().length < 3)}>{confirm}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** One booking, with only the actions that make sense for this person right now. */
export function BookingCard({ b, payments, compact, hideLink }: { b: Booking; payments?: PaymentsInfo; compact?: boolean; hideLink?: boolean }) {
  const respond = useRespond(); const withdraw = useWithdrawOffer(); const pay = usePay(); const complete = useComplete();
  const cancel = useCancelBooking(); const dispute = useDispute();
  const [dialog, setDialog] = useState<'cancel' | 'dispute' | 'review' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const customer = b.role === 'customer';
  const eventPassed = new Date(b.eventDate) <= new Date();
  const fail = (e: unknown) => setError(apiMessage(e));
  const busy = respond.isPending || withdraw.isPending || pay.isPending || complete.isPending;
  const closeDialog = () => { setDialog(null); setError(null); };

  return (
    <div className={cn('rounded-xl border bg-card p-4 shadow-sm', compact && 'p-3')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{b.title}</p>
          <p className="text-xs text-muted-foreground">{customer ? b.vendor.name : b.customer.name} · <CalendarDays className="mr-0.5 inline size-3" />{fmtDate(b.eventDate)}{b.fromRequest && ' · from your request'}</p>
        </div>
        <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', TONE[b.status])}>{STATUS_TEXT[b.status]}</span>
      </div>
      {b.description && !compact && <p className="mt-2 text-sm text-muted-foreground">{b.description}</p>}

      <p className="mt-3 font-heading text-2xl font-semibold">{rupees(b.amount)}</p>
      {!customer && b.vendorAmount != null && b.status !== 'CANCELLED' && (
        <p className="text-xs text-muted-foreground">Platform fee {rupees(b.commissionAmount ?? 0)} ({((b.commissionBps ?? 0) / 100).toFixed(1).replace(/\.0$/, '')}%) · you receive <strong className="text-foreground">{rupees(b.vendorAmount)}</strong>
          {b.payoutStatus && ` · payout ${b.payoutStatus === 'PAID' ? 'sent' : 'pending'}`}</p>
      )}
      {b.expiresAt && (b.status === 'OFFERED' || b.status === 'AWAITING_PAYMENT') && <p className="mt-1 text-xs text-muted-foreground">{b.status === 'OFFERED' ? 'Offer valid until' : 'Pay by'} {fmtDateTime(b.expiresAt)}</p>}
      {b.status === 'CANCELLED' && b.cancelReason && <p className="mt-1 text-xs text-muted-foreground">{b.cancelReason}</p>}
      {b.status === 'DISPUTED' && <p className="mt-2 rounded-md bg-destructive/5 px-3 py-2 text-xs">{b.disputedBy === b.role ? 'You raised a dispute' : 'A dispute was raised'}: {b.disputeReason}. The platform will review it and decide.</p>}
      {b.status === 'PAID' && customer && <p className="mt-2 flex gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />Your payment is held by Event Karwalo and goes to the vendor once the work is done.</p>}
      {b.review && <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Stars value={b.review.rating} />{customer ? 'Your review' : 'Customer review'}</div>}
      {error && !dialog && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        {customer && b.status === 'OFFERED' && <>
          <Button size="sm" disabled={busy} onClick={() => respond.mutate({ id: b.id, accept: true }, { onError: fail })}>Accept offer</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => respond.mutate({ id: b.id, accept: false }, { onError: fail })}>Decline</Button>
        </>}
        {customer && b.status === 'AWAITING_PAYMENT' && (payments?.open
          ? <Button size="sm" disabled={busy} onClick={() => { setError(null); pay.mutate(b.id, { onError: fail }); }}>{pay.isPending ? 'Paying…' : `Pay ${rupees(b.amount)}`}{payments.test && <FlaskConical className="ml-1" aria-label="test mode" />}</Button>
          : <p className="text-xs text-muted-foreground">Payments are not open yet. You will be able to pay here soon.</p>)}
        {customer && b.status === 'PAID' && <Button size="sm" disabled={busy || !eventPassed} title={eventPassed ? undefined : 'Available once the event date has arrived'} onClick={() => complete.mutate(b.id, { onError: fail })}>Confirm work is done</Button>}
        {!customer && b.status === 'OFFERED' && <Button size="sm" variant="outline" disabled={busy} onClick={() => withdraw.mutate(b.id, { onError: fail })}>Withdraw offer</Button>}
        {b.canReview && <Button size="sm" onClick={() => setDialog('review')}>Leave a review</Button>}
        {b.status === 'PAID' && <Button size="sm" variant="ghost" onClick={() => setDialog('dispute')}>Report a problem</Button>}
        {(b.status === 'AWAITING_PAYMENT' || b.status === 'PAID') && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDialog('cancel')}>Cancel</Button>}
        {!hideLink && b.status !== 'OFFERED' && <Button size="sm" variant="ghost" render={<Link to={`${customer ? '/bookings' : '/vendor/bookings'}/${b.id}`} />} nativeButton={false}>{b.status === 'CANCELLED' ? 'Details' : 'Details & receipt'}</Button>}
      </div>
      {payments?.test && customer && b.status === 'AWAITING_PAYMENT' && payments.open && <p className="mt-2 text-[11px] text-muted-foreground">Test mode: no real money is charged.</p>}

      {dialog === 'cancel' && (
        <ReasonDialog title="Cancel this booking?" required={false} destructive pending={cancel.isPending} error={error} confirm="Cancel booking" onClose={closeDialog}
          description={b.status === 'PAID' ? (customer ? 'You get your money back if the event is more than 3 days away.' : 'The customer is refunded in full. Cancelling paid jobs repeatedly gets your profile hidden.') : 'No payment has been made.'}
          onSubmit={(reason) => cancel.mutate({ id: b.id, reason }, { onSuccess: closeDialog, onError: fail })} />
      )}
      {dialog === 'review' && <ReviewDialog bookingId={b.id} vendorName={b.vendor.name} onClose={closeDialog} />}
      {dialog === 'dispute' && (
        <ReasonDialog title="Report a problem" required destructive={false} pending={dispute.isPending} error={error} confirm="Send to the platform" onClose={closeDialog}
          description="The money stays held while the platform reviews what happened and decides whether to release it or refund it."
          onSubmit={(reason) => dispute.mutate({ id: b.id, reason }, { onSuccess: closeDialog, onError: fail })} />
      )}
    </div>
  );
}
