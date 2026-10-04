import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { apiMessage } from '@/features/vendors/vendor-ui';
import { useCreateReview } from './reviews.api';
import { StarPicker } from './Stars';

/** The customer rates a completed job. One review per booking. */
export function ReviewDialog({ bookingId, vendorName, onClose }: { bookingId: string; vendorName: string; onClose: () => void }) {
  const create = useCreateReview();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (rating === 0) return setError('Choose a star rating.');
    setError(null);
    create.mutate({ bookingId, rating, comment: comment.trim() || null }, { onSuccess: onClose, onError: (er) => setError(apiMessage(er, 'Could not save your review.')) });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>How was {vendorName}?</DialogTitle>
            <DialogDescription>Your review is public and shows that you booked and paid through Event Karwalo. No phone numbers or links.</DialogDescription>
          </DialogHeader>
          <StarPicker value={rating} onChange={setRating} />
          <Textarea aria-label="Your review" rows={4} maxLength={1500} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="What went well, and what could be better? (optional)" />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Not now</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Saving…' : 'Post review'}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
