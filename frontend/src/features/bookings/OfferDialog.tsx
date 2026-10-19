import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { QuoteBuilder } from '@/features/quotes/QuoteBuilder';
import { checkDraft, emptyDraft, toPayload, useQuoteRules, type QuoteDraft } from '@/features/quotes/quotes.api';
import { apiMessage } from '@/features/vendors/vendor-ui';
import { useCreateOffer } from './bookings.api';

/** A vendor puts a quotation on a job for this customer. The customer accepts or declines in the chat, and pays in the stages the quotation sets. */
export function OfferDialog({ conversationId, customerName, onClose }: { conversationId: string; customerName: string; onClose: () => void }) {
  const create = useCreateOffer();
  const rules = useQuoteRules();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [description, setDescription] = useState('');
  const [draft, setDraft] = useState<QuoteDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const q = draft ?? (rules.data ? emptyDraft(rules.data) : null);
  const blocked = rules.data ? rules.data.kycRequired && !rules.data.kycApproved : false;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!q) return;
    if (title.trim().length < 3) return setError('Give the offer a short title.');
    if (!date) return setError('Choose the event date.');
    const problem = checkDraft(q, rules.data);
    if (problem) return setError(problem);
    setError(null);
    create.mutate({ conversationId, title: title.trim(), eventDate: new Date(`${date}T12:00`).toISOString(), description: description.trim() || null, ...toPayload(q) },
      { onSuccess: onClose, onError: (er) => setError(apiMessage(er, 'Could not send the offer.')) });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={submit} noValidate className="space-y-5">
          <DialogHeader>
            <DialogTitle>Send a quotation to {customerName}</DialogTitle>
            <DialogDescription>They can accept or decline, and pay on Event Karwalo in the stages you set. The platform fee comes out of the total. No phone numbers, links or payment details.</DialogDescription>
          </DialogHeader>
          {blocked && (
            <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
              <span className="flex items-center gap-2"><ShieldAlert className="size-4 text-warning" />Complete your verification before sending quotations.</span>
              <Link to="/vendor/verification" className="font-medium text-primary hover:underline" onClick={onClose}>Verify my business</Link>
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
            <div className="space-y-1.5"><Label htmlFor="o-title">What you will do</Label><Input id="o-title" autoFocus maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. DJ night with sound and lights" /></div>
            <div className="space-y-1.5"><Label htmlFor="o-date">Event date</Label><Input id="o-date" type="date" min={new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)} value={date} onChange={(e) => setDate(e.target.value)} /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="o-desc">A message to the customer <span className="font-normal text-muted-foreground">(optional)</span></Label><Textarea id="o-desc" rows={2} maxLength={1500} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          {q && <QuoteBuilder draft={q} onChange={setDraft} rules={rules.data} eventDate={date ? new Date(`${date}T12:00`).toISOString() : undefined} idPrefix="offer" />}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={create.isPending || !q || blocked}>{create.isPending ? 'Sending…' : 'Send quotation'}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
