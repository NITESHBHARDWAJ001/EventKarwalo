import { useState } from 'react';
import { Check, MessageSquareHeart } from 'lucide-react';
import { ApiError } from '@/api/client';
import { FormRenderer } from '@/features/forms/FormRenderer';
import { submitFeedback, type PublicEvent } from './public.api';

/** Open, anonymous feedback — no account, no reference code, nothing to look up afterwards. */
export function FeedbackSection({ data, preview }: { data: PublicEvent; preview: boolean }) {
  const fb = data.feedback!;
  const slug = data.event.slug;
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string> | undefined>();
  const [honeypot, setHoneypot] = useState('');

  if (!fb.available) {
    return (
      <div className="rounded-2xl border bg-card p-8 text-center shadow-sm">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-muted text-muted-foreground"><MessageSquareHeart className="size-5" /></span>
        <h3 className="mt-4 font-sans text-xl font-semibold">Feedback opens soon</h3>
        <p className="mt-1 text-muted-foreground">The organizers haven't opened feedback yet.</p>
      </div>
    );
  }

  if (done) {
    return (
      <div className="rounded-2xl border bg-card p-8 text-center shadow-sm" role="status">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-success/15 text-success"><Check className="size-7" /></span>
        <h3 className="mt-4 text-3xl font-semibold">{fb.form.definition.successMessage || 'Thanks for the feedback!'}</h3>
      </div>
    );
  }

  const onSubmit = async (answers: Record<string, unknown>) => {
    setSubmitting(true);
    setMessage(null);
    try {
      await submitFeedback(slug, answers, honeypot);
      setDone(true);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'SUBMISSION_INVALID') setServerErrors(e.details as Record<string, string>);
      setMessage(e instanceof ApiError ? (e.status === 429 ? 'Too many attempts. Please wait a little and try again.' : e.message) : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
      {fb.note && <p className="mb-6 text-sm text-muted-foreground">{fb.note}</p>}
      {preview && <p className="mb-5 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">Preview: you can fill this in, but nothing is sent.</p>}
      {message && <p role="alert" className="mb-5 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{message}</p>}

      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website<input tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} /></label>
      </div>

      <FormRenderer
        definition={fb.form.definition} submitting={submitting} serverErrors={serverErrors} preview={false}
        onSubmit={preview ? () => setMessage('This is a preview, so nothing was submitted.') : onSubmit}
      />
    </div>
  );
}
