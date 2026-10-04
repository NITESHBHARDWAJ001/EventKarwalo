import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { apiMessage } from '@/features/vendors/vendor-ui';
import { useCreateOffer } from './bookings.api';

/** A vendor puts a price on a job for this customer. The customer accepts or declines in the chat. */
export function OfferDialog({ conversationId, customerName, onClose }: { conversationId: string; customerName: string; onClose: () => void }) {
  const create = useCreateOffer();
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(amount);
    if (title.trim().length < 3) return setError('Give the offer a short title.');
    if (!Number.isInteger(n) || n <= 0) return setError('Enter the price in whole rupees.');
    if (!date) return setError('Choose the event date.');
    setError(null);
    create.mutate({ conversationId, title: title.trim(), amount: n, eventDate: new Date(`${date}T12:00`).toISOString(), description: description.trim() || null },
      { onSuccess: onClose, onError: (er) => setError(apiMessage(er, 'Could not send the offer.')) });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>Make an offer to {customerName}</DialogTitle>
            <DialogDescription>They can accept or decline, and pay on Event Karwalo. The platform fee comes out of this price. No phone numbers, links or payment details.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="o-title">What you will do</Label><Input id="o-title" autoFocus maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. DJ night, 2 hours with sound and lights" /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="o-amt">Price (₹)</Label><Input id="o-amt" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="o-date">Event date</Label><Input id="o-date" type="date" min={new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)} value={date} onChange={(e) => setDate(e.target.value)} /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="o-desc">Details <span className="font-normal text-muted-foreground">(optional)</span></Label><Textarea id="o-desc" rows={3} maxLength={1500} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Sending…' : 'Send offer'}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
