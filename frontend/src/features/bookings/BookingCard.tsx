import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Check, CircleDashed, FlaskConical, ShieldCheck, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { fmtDate, fmtDateTime } from '@/features/requests/request-ui';
import { apiMessage, rupees } from '@/features/vendors/vendor-ui';
import { cn } from '@/lib/utils';
import { ReviewDialog } from '@/features/reviews/ReviewDialog';
import { Stars } from '@/features/reviews/Stars';
import { useSession } from '@/stores/session.store';
import { STATUS_TEXT, useCancelBooking, useComplete, useDispute, usePay, useRespond, useVerifyPayment, useWithdrawOffer, type Booking, type Installment, type PaymentsInfo } from './bookings.api';
import { openCheckout } from './checkout';

const TONE: Record<Booking['status'], string> = {
  OFFERED: 'bg-warning/15 text-warning', AWAITING_PAYMENT: 'bg-warning/15 text-warning', CONFIRMED: 'bg-info/12 text-info', PAID: 'bg-info/12 text-info', COMPLETED: 'bg-success/15 text-success',
  CANCELLED: 'bg-muted text-muted-foreground', DISPUTED: 'bg-destructive/10 text-destructive',
};

const STEP_TEXT: Record<Installment['status'], string> = { PENDING: 'To pay', PAID: 'Paid', REFUNDED: 'Refunded', CANCELLED: 'Cancelled' };

/** A small form asking for a reason, used for cancelling and disputing. */
function ReasonDialog({ title, description, notice, confirm, required, destructive, pending, error, onClose, onSubmit }: {
  title: string; description: string; notice?: React.ReactNode; confirm: string; required: boolean; destructive?: boolean; pending: boolean; error: string | null; onClose: () => void; onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSubmit(reason.trim()); }}>
          <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
          {notice}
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

/** Each payment of a booking: what it is, when it falls due, and whether it has been made. */
function PaymentSteps({ b }: { b: Booking }) {
  const now = Date.now();
  return (
    <ol className="mt-3 divide-y rounded-lg border text-sm" aria-label="Payments">
      {b.installments.map((i) => {
        const late = i.status === 'PENDING' && i.dueAt != null && new Date(i.dueAt).getTime() < now;
        return (
          <li key={i.id} className="flex items-center gap-3 px-3 py-2">
            {i.status === 'PAID' ? <Check className="size-4 shrink-0 text-success" aria-hidden /> : i.status === 'PENDING' ? <CircleDashed className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : <span className="size-4 shrink-0" />}
            <span className="min-w-0 flex-1">
              <span className="font-medium">{i.label}</span> <span className="text-muted-foreground">· {i.percent}%</span>
              <span className={cn('block text-xs', late ? 'font-medium text-destructive' : 'text-muted-foreground')}>
                {i.status === 'PAID' && i.paidAt ? `Paid ${fmtDate(i.paidAt)}` : i.status === 'PENDING' && i.dueAt ? `${late ? 'Overdue, was due' : 'Due'} ${fmtDate(i.dueAt)}` : STEP_TEXT[i.status]}
              </span>
            </span>
            <span className={cn('tabular-nums', i.status === 'PAID' ? 'text-muted-foreground' : 'font-medium')}>{rupees(i.amount)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** One booking, with only the actions that make sense for this person right now. */
export function BookingCard({ b, payments, compact, hideLink }: { b: Booking; payments?: PaymentsInfo; compact?: boolean; hideLink?: boolean }) {
  const respond = useRespond(); const withdraw = useWithdrawOffer(); const pay = usePay(); const verify = useVerifyPayment(); const complete = useComplete();
  const cancel = useCancelBooking(); const dispute = useDispute();
  const user = useSession((s) => s.me?.user);
  const [dialog, setDialog] = useState<'cancel' | 'dispute' | 'review' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const customer = b.role === 'customer';
  const eventPassed = new Date(b.eventDate) <= new Date();
  const fail = (e: unknown) => setError(apiMessage(e));
  const busy = respond.isPending || withdraw.isPending || pay.isPending || verify.isPending || complete.isPending || paying;
  const closeDialog = () => { setDialog(null); setError(null); };
  const next = b.nextPayment;
  const moneyIn = b.status === 'CONFIRMED' || b.status === 'PAID';
  const showSteps = b.installments.length > 1 || (b.installments.length === 1 && b.installments[0]!.status !== 'PENDING');
  const percentPaid = b.amount > 0 ? Math.min(100, Math.round((b.paid / b.amount) * 100)) : 0;

  /** Pay the next payment: straight away on the test provider, or in the gateway's window. */
  const payNext = async () => {
    setError(null); setNotice(null);
    try {
      const res = await pay.mutateAsync(b.id);
      if (!res.checkout) return;
      setPaying(true);
      const out = await openCheckout(res.checkout, { name: user?.name, email: user?.email });
      if (out.status === 'paid') { await verify.mutateAsync({ id: b.id, orderId: out.orderId, paymentId: out.paymentId, signature: out.signature }); setNotice('Payment received. Thank you!'); }
      else if (out.status === 'failed') setError(out.message);
      else setNotice('Payment window closed. You have not been charged.');
    } catch (e) { fail(e); } finally { setPaying(false); }
  };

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
      {moneyIn && b.installments.length > 1 && (
        <div className="mt-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={percentPaid} aria-valuemin={0} aria-valuemax={100} aria-label="Paid so far"><div className="h-full rounded-full bg-success" style={{ width: `${percentPaid}%` }} /></div>
          <p className="mt-1 text-xs text-muted-foreground">{rupees(b.paid)} paid{b.balance > 0 && <> · <strong className="text-foreground">{rupees(b.balance)}</strong> still to pay</>}</p>
        </div>
      )}
      {!customer && b.vendorAmount != null && b.status !== 'CANCELLED' && (
        <p className="mt-1 text-xs text-muted-foreground">Platform fee {rupees(b.commissionAmount ?? 0)} ({((b.commissionBps ?? 0) / 100).toFixed(1).replace(/\.0$/, '')}%) · you receive <strong className="text-foreground">{rupees(b.vendorAmount)}</strong>
          {moneyIn && b.receivedSoFar != null && <> ({rupees(b.receivedSoFar)} held for you so far)</>}
          {b.payoutStatus && ` · payout ${b.payoutStatus === 'PAID' ? 'sent' : 'pending'}`}</p>
      )}
      {b.expiresAt && (b.status === 'OFFERED' || b.status === 'AWAITING_PAYMENT') && <p className="mt-1 text-xs text-muted-foreground">{b.status === 'OFFERED' ? 'Offer valid until' : 'Pay by'} {fmtDateTime(b.expiresAt)}</p>}
      {showSteps && !compact && <PaymentSteps b={b} />}
      {next?.overdue && customer && <p role="alert" className="mt-2 flex gap-2 rounded-md bg-destructive/8 px-3 py-2 text-xs text-destructive"><TriangleAlert className="mt-0.5 size-4 shrink-0" />A payment is overdue. Please pay now or the booking may be cancelled.</p>}
      {b.status === 'CANCELLED' && b.cancelReason && <p className="mt-1 text-xs text-muted-foreground">{b.cancelReason}</p>}
      {b.status === 'DISPUTED' && <p className="mt-2 rounded-md bg-destructive/5 px-3 py-2 text-xs">{b.disputedBy === b.role ? 'You raised a dispute' : 'A dispute was raised'}: {b.disputeReason}. The platform will review it and decide.</p>}
      {moneyIn && customer && <p className="mt-2 flex gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />{b.status === 'PAID' ? 'Your payment is held by Event Karwalo and goes to the vendor once the work is done.' : 'What you have paid is held by Event Karwalo and goes to the vendor once the work is done.'}</p>}
      {b.review && <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Stars value={b.review.rating} />{customer ? 'Your review' : 'Customer review'}</div>}
      {error && !dialog && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
      {notice && !error && <p role="status" className="mt-2 text-xs text-success">{notice}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        {customer && b.status === 'OFFERED' && <>
          <Button size="sm" disabled={busy} onClick={() => respond.mutate({ id: b.id, accept: true }, { onError: fail })}>Accept offer</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => respond.mutate({ id: b.id, accept: false }, { onError: fail })}>Decline</Button>
        </>}
        {customer && next && (payments?.open
          ? <Button size="sm" disabled={busy} onClick={() => void payNext()}>{busy ? 'Paying…' : next.label === 'Full payment' ? `Pay ${rupees(next.amount)}` : `Pay ${next.label.toLowerCase()} ${rupees(next.amount)}`}{payments.test && <FlaskConical className="ml-1" aria-label="test mode" />}</Button>
          : <p className="text-xs text-muted-foreground">Payments are not open yet. You will be able to pay here soon.</p>)}
        {customer && b.status === 'PAID' && <Button size="sm" disabled={busy || !eventPassed} title={eventPassed ? undefined : 'Available once the event date has arrived'} onClick={() => complete.mutate(b.id, { onError: fail })}>Confirm work is done</Button>}
        {!customer && b.status === 'OFFERED' && <Button size="sm" variant="outline" disabled={busy} onClick={() => withdraw.mutate(b.id, { onError: fail })}>Withdraw offer</Button>}
        {b.canReview && <Button size="sm" onClick={() => setDialog('review')}>Leave a review</Button>}
        {moneyIn && <Button size="sm" variant="ghost" onClick={() => setDialog('dispute')}>Report a problem</Button>}
        {(b.status === 'AWAITING_PAYMENT' || moneyIn) && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDialog('cancel')}>Cancel</Button>}
        {!hideLink && b.status !== 'OFFERED' && <Button size="sm" variant="ghost" render={<Link to={`${customer ? '/bookings' : '/vendor/bookings'}/${b.id}`} />} nativeButton={false}>{b.status === 'CANCELLED' ? 'Details' : 'Details & receipt'}</Button>}
      </div>
      {payments?.test && customer && next && payments.open && <p className="mt-2 text-[11px] text-muted-foreground">Test mode: no real money is charged.</p>}

      {dialog === 'cancel' && (
        <ReasonDialog title="Cancel this booking?" required={false} destructive pending={cancel.isPending} error={error} confirm="Cancel booking" onClose={closeDialog}
          description={!moneyIn ? 'No payment has been made.' : customer ? 'Cancelling is allowed, but how much you get back depends on how close the event is.' : 'The customer is refunded in full. Cancelling paid jobs repeatedly gets your profile hidden.'}
          notice={moneyIn && customer && b.cancelPreview && (
            <p className={cn('rounded-md px-3 py-2 text-sm', (b.cancelPreview.percent ?? 0) === 100 ? 'bg-success/10' : 'bg-warning/10')}>
              {(b.cancelPreview.percent ?? 0) > 0
                ? <>If you cancel now you get back <strong>{rupees(b.cancelPreview.amount)}</strong> of the {rupees(b.paid)} you paid ({b.cancelPreview.percent}%).</>
                : <>The event is too close for a refund. If you cancel now you get back <strong>nothing</strong> of the {rupees(b.paid)} you paid.</>}
            </p>
          )}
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
