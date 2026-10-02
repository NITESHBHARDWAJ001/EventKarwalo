import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, Lock, Users } from 'lucide-react';
import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { FormRenderer } from '@/features/forms/FormRenderer';
import { publicUploader } from '@/features/forms/upload';
import { formatDateTime } from '@/utils/format';
import { registerForEvent, type PublicEvent } from './public.api';

const CLOSED_COPY = {
  closed: ['Registration is closed', 'Registration for this event has ended.'],
  full: ['Registration is full', 'All places have been taken. Check back in case spots open up.'],
  no_form: ['Registration opens soon', 'The organizers have not opened registration yet.'],
} as const;

/** Public sign-up. No account; the registrant keeps a reference code to check their status. */
export function RegistrationSection({ data, preview }: { data: PublicEvent; preview: boolean }) {
  const reg = data.registration!;
  const slug = data.event.slug;
  const [done, setDone] = useState<{ reference: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string> | undefined>();
  const [copied, setCopied] = useState(false);
  const [honeypot, setHoneypot] = useState('');

  if (!reg.available) {
    const [title, body] = CLOSED_COPY[reg.reason];
    return (
      <div className="rounded-2xl border bg-card p-8 text-center shadow-sm">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-muted text-muted-foreground"><Lock className="size-5" /></span>
        <h3 className="mt-4 font-sans text-xl font-semibold">{title}</h3>
        <p className="mt-1 text-muted-foreground">{body}</p>
        <p className="mt-5 text-sm text-muted-foreground">Already registered? <a href="#status" className="font-medium text-primary hover:underline">Check your status</a></p>
      </div>
    );
  }

  if (done) {
    const message = reg.form.definition.successMessage || 'You are registered!';
    return (
      <div className="rounded-2xl border bg-card p-8 text-center shadow-sm" role="status">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-success/15 text-success"><Check className="size-7" /></span>
        <h3 className="mt-4 text-3xl font-semibold">{message}</h3>
        <p className="mt-2 text-muted-foreground">Keep this reference code. You'll need it to check your registration.</p>
        <div className="mx-auto mt-5 flex max-w-sm items-center justify-between gap-3 rounded-xl border bg-muted/50 px-5 py-3">
          <code className="font-mono text-xl font-semibold tracking-wider" aria-label="Reference code">{done.reference}</code>
          <Button variant="ghost" size="sm" onClick={() => { void navigator.clipboard?.writeText(done.reference); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>
            {copied ? <><Check /> Copied</> : <><Copy /> Copy</>}
          </Button>
        </div>
        <Button className="mt-6" render={<Link to={`/e/${slug}/registration/${done.reference}`} />} nativeButton={false}>Open my event page</Button>
        <p className="mt-4 text-sm text-muted-foreground">Prefer not to keep a code? <Link to="/register" className="font-medium text-primary hover:underline">Create an account</Link> or <Link to="/login" className="font-medium text-primary hover:underline">sign in</Link> with the email you just used, and this registration appears under My events.</p>
      </div>
    );
  }

  const onSubmit = async (answers: Record<string, unknown>) => {
    setSubmitting(true);
    setMessage(null);
    try {
      const res = await registerForEvent(slug, answers, honeypot);
      setDone({ reference: res.reference });
      window.scrollTo({ top: document.getElementById('register')?.offsetTop ?? 0, behavior: 'smooth' });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'SUBMISSION_INVALID') setServerErrors(e.details as Record<string, string>);
      setMessage(
        e instanceof ApiError
          ? e.status === 429 ? 'Too many attempts. Please wait a little and try again.' : e.message
          : 'Something went wrong. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
      <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
        {reg.spotsLeft !== null && reg.spotsLeft <= 100 && (
          <span className="inline-flex items-center gap-1.5 font-medium text-warning"><Users className="size-4" />Only {reg.spotsLeft} {reg.spotsLeft === 1 ? 'spot' : 'spots'} left</span>
        )}
        {reg.closesAt && <span>Closes {formatDateTime(reg.closesAt)}</span>}
        {reg.note && <span>{reg.note}</span>}
      </div>
      {preview && <p className="mb-5 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">Preview: you can fill this in, but nothing is sent.</p>}
      {message && <p role="alert" className="mb-5 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{message}</p>}

      {/* Honeypot: invisible to people, irresistible to bots. Anything typed here silently discards the submission. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website<input tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} /></label>
      </div>

      <FormRenderer
        definition={reg.form.definition} submitting={submitting} serverErrors={serverErrors} preview={false}
        upload={publicUploader(slug)}
        onSubmit={preview ? () => setMessage('This is a preview, so nothing was submitted.') : onSubmit}
      />
    </div>
  );
}
