import { useState } from 'react';
import { BadgeCheck } from 'lucide-react';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { fmtDate } from '@/features/requests/request-ui';
import { apiMessage } from '@/features/vendors/vendor-ui';
import { cn } from '@/lib/utils';
import { useAdminReviews, useHideReview, usePublicReviews, useReceivedReviews, useReplyToReview, type PublicReview } from './reviews.api';
import { Stars } from './Stars';
import { ReportButton } from '@/features/vendors/vendor-extras-ui';

function ReviewItem({ r, vendorName, extra }: { r: PublicReview; vendorName?: string; extra?: React.ReactNode }) {
  return (
    <li className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Stars value={r.rating} />
        <span className="text-sm font-medium">{r.reviewer}</span>
        <span className="text-xs text-muted-foreground">{fmtDate(r.createdAt)}</span>
        <span className="inline-flex items-center gap-1 text-xs text-success"><BadgeCheck className="size-3.5" />Booked on Event Karwalo</span>
      </div>
      {r.comment && <p className="mt-2 whitespace-pre-line text-sm">{r.comment}</p>}
      <div className="mt-2 text-right"><ReportButton targetType="REVIEW" target={r.id} title="Report this review" label="Report" /></div>
      {r.vendorReply && (
        <div className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-sm">
          <p className="text-xs font-semibold">Reply from {vendorName ?? 'the vendor'}</p>
          <p className="mt-0.5 whitespace-pre-line text-muted-foreground">{r.vendorReply}</p>
        </div>
      )}
      {extra}
    </li>
  );
}

/** The reviews block on a vendor's public page: the average, how ratings are spread, and the reviews themselves. */
export function ReviewsSection({ slug, vendorName }: { slug: string; vendorName: string }) {
  const [page, setPage] = useState(1);
  const { data, isPending, isError, refetch, isPlaceholderData } = usePublicReviews(slug, page);
  if (isPending) return <Skeleton className="h-28 rounded-xl" />;
  if (isError || !data) return <ErrorState message="We couldn't load reviews." onRetry={() => void refetch()} />;
  const { summary } = data;
  if (summary.count === 0) {
    return (
      <div className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">No reviews yet</p>
        <p className="mt-1">Reviews on Event Karwalo come only from people who booked and paid this vendor through the platform, so every one is real.</p>
      </div>
    );
  }
  const pages = Math.max(1, Math.ceil(summary.count / data.pageSize));
  return (
    <div>
      <div className="flex flex-wrap items-center gap-6 rounded-xl border bg-card p-5 shadow-sm">
        <div className="text-center">
          <p className="font-heading text-4xl font-semibold">{summary.average?.toFixed(1)}</p>
          <Stars value={summary.average ?? 0} className="mt-1" />
          <p className="mt-1 text-xs text-muted-foreground">{summary.count} review{summary.count === 1 ? '' : 's'}</p>
        </div>
        <ul className="min-w-48 flex-1 space-y-1" aria-label="Rating spread">
          {[5, 4, 3, 2, 1].map((n) => {
            const c = summary.distribution[n] ?? 0;
            return (
              <li key={n} className="flex items-center gap-2 text-xs">
                <span className="w-3 text-right">{n}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-warning" style={{ width: `${(c / summary.count) * 100}%` }} /></span>
                <span className="w-5 text-muted-foreground">{c}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <ul className={cn('mt-4 space-y-3', isPlaceholderData && 'opacity-60')}>{data.reviews.map((r) => <ReviewItem key={r.id} r={r} vendorName={vendorName} />)}</ul>
      {pages > 1 && (
        <nav className="mt-5 flex items-center justify-center gap-3" aria-label="Review pages">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className="text-sm text-muted-foreground">Page {page} of {pages}</span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
        </nav>
      )}
    </div>
  );
}

function ReplyDialog({ id, reviewer, onClose }: { id: string; reviewer: string; onClose: () => void }) {
  const reply = useReplyToReview();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); reply.mutate({ id, reply: text.trim() }, { onSuccess: onClose, onError: (er) => setError(apiMessage(er)) }); }}>
          <DialogHeader><DialogTitle>Reply to {reviewer}</DialogTitle><DialogDescription>Your reply is public and cannot be changed afterwards. Stay polite and factual. No contact details.</DialogDescription></DialogHeader>
          <Textarea aria-label="Reply" autoFocus rows={4} maxLength={800} value={text} onChange={(e) => setText(e.target.value)} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={reply.isPending || text.trim().length < 2}>Post reply</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The vendor's own view of their reviews, with a reply button on each one that has no reply yet. */
export function VendorReviewsPage() {
  const { data, isPending, isError, refetch } = useReceivedReviews();
  const [replying, setReplying] = useState<{ id: string; reviewer: string } | null>(null);
  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl font-semibold">Reviews</h1>
      <p className="mt-1 text-sm text-muted-foreground">What customers say after a completed booking. You can answer each review once, in public.</p>
      <div className="mt-6">
        {isPending && <Skeleton className="h-28 rounded-xl" />}
        {isError && <ErrorState message="We couldn't load your reviews." onRetry={() => void refetch()} />}
        {data && (data.reviews.length === 0
          ? <EmptyState title="No reviews yet">After a booking is completed, the customer can review it. Reviews appear here and on your public page.</EmptyState>
          : (
            <>
              <p className="mb-4 flex items-center gap-3 text-sm"><span className="font-heading text-2xl font-semibold">{data.average?.toFixed(1)}</span><Stars value={data.average ?? 0} /><span className="text-muted-foreground">{data.count} review{data.count === 1 ? '' : 's'}</span></p>
              <ul className="space-y-3">
                {data.reviews.map((r) => (
                  <ReviewItem key={r.id} r={r} extra={(
                    <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>For: {r.job}</span>
                      {!r.vendorReply && <Button size="sm" variant="outline" onClick={() => setReplying({ id: r.id, reviewer: r.reviewer })}>Reply</Button>}
                    </div>
                  )} />
                ))}
              </ul>
            </>
          ))}
      </div>
      {replying && <ReplyDialog id={replying.id} reviewer={replying.reviewer} onClose={() => setReplying(null)} />}
    </div>
  );
}

/** Platform admin: all reviews, with a way to hide abusive ones (they stop counting towards the rating). */
export function ReviewsAdmin() {
  const { data } = useAdminReviews();
  const hide = useHideReview();
  const [target, setTarget] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  if (!data?.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold">Reviews</h2>
      <p className="text-sm text-muted-foreground">Hide a review only for abuse or rule-breaking, not because a vendor dislikes it. Hidden reviews stop counting towards the rating.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <ul className="space-y-2">
        {data.slice(0, 20).map((r) => (
          <li key={r.id} className={cn('rounded-xl border bg-card p-3 shadow-sm', r.hidden && 'opacity-70')}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"><Stars value={r.rating} /><strong>{r.vendor}</strong><span className="text-muted-foreground">by {r.customer} · {r.job}</span>{r.hidden && <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive">Hidden</span>}</div>
            {r.comment && <p className="mt-1 text-sm">{r.comment}</p>}
            {r.hidden && r.hiddenReason && <p className="mt-1 text-xs text-muted-foreground">Reason: {r.hiddenReason}</p>}
            <div className="mt-2">
              {r.hidden
                ? <Button size="sm" variant="outline" disabled={hide.isPending} onClick={() => hide.mutate({ id: r.id, hidden: false }, { onError: (e) => setError(apiMessage(e)) })}>Restore</Button>
                : target === r.id
                  ? <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); hide.mutate({ id: r.id, hidden: true, reason: reason.trim() }, { onSuccess: () => { setTarget(null); setReason(''); }, onError: (er) => setError(apiMessage(er)) }); }}>
                    <input aria-label="Reason for hiding" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" className="h-8 min-w-48 flex-1 rounded-lg border border-input bg-transparent px-2.5 text-sm" />
                    <Button size="sm" variant="destructive" type="submit" disabled={hide.isPending || reason.trim().length < 3}>Hide</Button>
                    <Button size="sm" variant="ghost" type="button" onClick={() => setTarget(null)}>Cancel</Button>
                  </form>
                  : <Button size="sm" variant="ghost" onClick={() => { setTarget(r.id); setReason(''); }}>Hide…</Button>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
