import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, Link2 } from 'lucide-react';
import { ApiError, api } from '@/api/client';
import { BrandMark } from '@/components/Brand';
import { EmptyState, ErrorState, FullScreenLoader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormRenderer } from '@/features/forms/FormRenderer';
import type { FormDefinition } from '@/features/forms/engine/form-definition';
import type { AnswerMap } from '@/features/forms/engine/form-engine';
import { sharedFormUploader } from '@/features/forms/upload';
import type { ThemeConfig } from '@/theme/theme.schema';
import { resolveMode, themeStyle } from '@/theme/theme-engine';
import { cn } from '@/lib/utils';
import { publicUrl } from '@/utils/public-url';

interface PublicForm {
  form: { name: string; description: string | null; definition: FormDefinition };
  event: { name: string; slug: string };
  organizer: { name: string; logoUrl: string | null };
  theme: ThemeConfig;
  note: string;
  allowDrafts: boolean;
  state: { open: true } | { open: false; reason: 'closed' | 'full' };
}

const codeOk = (c: string) => /^[0-9A-Za-z]{4}-[0-9A-Za-z]{4}-[0-9A-Za-z]{4}$/.test(c.trim());

/** A form shared with a link (/f/:code): no account, its own colours, and save-and-resume. */
export function PublicFormPage() {
  const { code = '' } = useParams();
  const [params] = useSearchParams();
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['public-shared-form', code],
    queryFn: () => api<PublicForm>(`/public/forms/${code}`, { skipRefresh: true }),
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2,
  });

  const [resumeRef, setResumeRef] = useState<string | null>(null);
  const [initial, setInitial] = useState<AnswerMap | undefined>(undefined);
  const [formKey, setFormKey] = useState(0);
  const [resumeInput, setResumeInput] = useState(params.get('resume') ?? '');
  const [resumeMsg, setResumeMsg] = useState<string | null>(null);
  const [autoTried, setAutoTried] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string> | undefined>();
  const [done, setDone] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');

  const loadDraft = async (ref: string) => {
    setResumeMsg(null);
    try {
      const d = await api<{ ref: string; data: AnswerMap }>(`/public/forms/${code}/drafts/${ref.trim().toUpperCase()}`, { skipRefresh: true });
      setInitial(d.data); setResumeRef(d.ref); setFormKey((k) => k + 1); setSaved(null);
      setResumeMsg('Welcome back. Your saved answers are filled in below.');
    } catch (e) {
      setResumeMsg(e instanceof ApiError && e.status === 404 ? 'We could not find a saved response with that code. It may have expired.' : 'Could not load it. Please try again.');
    }
  };

  // A link like /f/abc?resume=XXXX-XXXX-XXXX picks up where the person left off.
  useEffect(() => {
    if (!data || autoTried) return;
    setAutoTried(true);
    const ref = params.get('resume');
    if (ref && data.allowDrafts && codeOk(ref)) void loadDraft(ref);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (isPending) return <FullScreenLoader />;
  if (isError) {
    return (
      <div className="grid min-h-screen place-items-center px-5">
        {error instanceof ApiError && error.status === 404
          ? <div className="text-center"><BrandMark className="mx-auto size-10" /><EmptyState title="This form isn't available">The link may be wrong, or the form may have been closed.</EmptyState><Link to="/" className="text-sm font-medium text-primary hover:underline">Go to Event Karwalo</Link></div>
          : <ErrorState message="We couldn't load this form. Please try again." onRetry={() => void refetch()} />}
      </div>
    );
  }

  const { form, event, organizer, theme, note, allowDrafts, state } = data;
  const wrap = (children: React.ReactNode) => (
    <div className={cn('min-h-screen bg-background text-foreground', resolveMode(theme.mode) === 'dark' && 'dark')} style={themeStyle(theme)}>
      <div className="mx-auto max-w-2xl px-5 py-10 sm:py-14">
        <Link to={`/e/${event.slug}`} className="inline-flex items-center gap-2.5 text-sm text-muted-foreground hover:text-foreground">
          {organizer.logoUrl ? <img src={organizer.logoUrl} alt="" className="size-7 rounded-md object-cover" /> : <BrandMark className="size-7" />}
          <span>{event.name}</span>
        </Link>
        {children}
      </div>
    </div>
  );

  if (done) {
    return wrap(
      <div className="mt-8 rounded-2xl border bg-card p-8 text-center shadow-sm" role="status">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-success/15 text-success"><Check className="size-7" /></span>
        <h1 className="mt-4 font-heading text-3xl font-semibold">{form.definition.successMessage || 'Thank you! Your response was sent.'}</h1>
        <p className="mt-2 text-muted-foreground">Keep this reference in case you need to mention it to the organizers.</p>
        <code className="mx-auto mt-5 block w-fit rounded-xl border bg-muted/50 px-5 py-3 font-mono text-lg font-semibold tracking-wider">{done}</code>
        <Button className="mt-6" variant="outline" render={<Link to={`/e/${event.slug}`} />} nativeButton={false}>Back to {event.name}</Button>
      </div>,
    );
  }

  const onSubmit = async (answers: AnswerMap) => {
    setSubmitting(true); setMessage(null); setServerErrors(undefined);
    try {
      const res = await api<{ reference: string }>(`/public/forms/${code}/submit`, { method: 'POST', skipRefresh: true, body: { data: answers, resumeRef: resumeRef ?? undefined, website: honeypot || undefined } });
      setDone(res.reference);
      window.scrollTo({ top: 0 });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'SUBMISSION_INVALID') setServerErrors(e.details as Record<string, string>);
      setMessage(e instanceof ApiError ? (e.status === 429 ? 'Too many attempts. Please wait a little and try again.' : e.message) : 'Something went wrong. Please try again.');
    } finally { setSubmitting(false); }
  };

  const onSaveDraft = async (answers: AnswerMap) => {
    setSavingDraft(true); setMessage(null);
    try {
      const res = await api<{ ref: string }>(`/public/forms/${code}/drafts`, { method: 'POST', skipRefresh: true, body: { data: answers, ref: resumeRef ?? undefined, website: honeypot || undefined } });
      setResumeRef(res.ref); setSaved(res.ref);
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : 'Could not save right now. Please try again.');
    } finally { setSavingDraft(false); }
  };

  const copy = (what: 'code' | 'link', text: string) => { void navigator.clipboard?.writeText(text); setCopied(what); setTimeout(() => setCopied(null), 1800); };
  const resumeLink = saved ? publicUrl(`/f/${code}?resume=${saved}`) : '';

  return wrap(
    <>
      <h1 className="mt-8 font-heading text-4xl font-semibold tracking-tight">{form.name}</h1>
      {form.description && <p className="mt-2 text-lg text-muted-foreground">{form.description}</p>}
      {note && <p className="mt-4 rounded-lg border bg-muted/50 px-4 py-3 text-sm">{note}</p>}

      {!state.open ? (
        <div className="mt-8 rounded-2xl border bg-card p-8 text-center shadow-sm" role="status">
          <h2 className="text-xl font-semibold">{state.reason === 'full' ? 'This form is full' : 'This form is closed'}</h2>
          <p className="mt-1 text-muted-foreground">{state.reason === 'full' ? 'It has reached the maximum number of responses.' : 'It is no longer accepting responses.'}</p>
        </div>
      ) : (
        <div className="mt-8 rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
          {allowDrafts && !resumeRef && !saved && (
            <form className="mb-6 flex flex-wrap items-center gap-2 border-b pb-5 text-sm" onSubmit={(e) => { e.preventDefault(); if (codeOk(resumeInput)) void loadDraft(resumeInput); else setResumeMsg('Enter the code exactly as it looks: XXXX-XXXX-XXXX.'); }}>
              <label htmlFor="resume-code" className="text-muted-foreground">Already started?</label>
              <Input id="resume-code" className="h-8 w-44 font-mono" placeholder="Saved code" value={resumeInput} onChange={(e) => setResumeInput(e.target.value)} />
              <Button type="submit" size="sm" variant="outline">Continue</Button>
            </form>
          )}
          {resumeMsg && <p role="status" className="mb-5 rounded-md bg-muted px-3 py-2 text-sm">{resumeMsg}</p>}

          {saved && (
            <div role="status" className="mb-6 space-y-3 rounded-xl border border-success/40 bg-success/10 p-4 text-sm">
              <p className="font-medium">Saved. Come back any time in the next 30 days.</p>
              <p className="text-muted-foreground">Use this code, or the link below, to continue. Anyone with them can open your saved answers, so keep them private.</p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded-lg border bg-card px-3 py-1.5 font-mono text-base font-semibold tracking-wider">{saved}</code>
                <Button type="button" size="sm" variant="outline" onClick={() => copy('code', saved)}>{copied === 'code' ? <><Check /> Copied</> : <><Copy /> Copy code</>}</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => copy('link', resumeLink)}>{copied === 'link' ? <><Check /> Copied</> : <><Link2 /> Copy link</>}</Button>
              </div>
            </div>
          )}
          {message && <p role="alert" className="mb-5 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{message}</p>}

          <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label>Website<input tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} /></label>
          </div>

          <FormRenderer
            key={formKey} definition={form.definition} initial={initial} submitting={submitting} serverErrors={serverErrors}
            upload={sharedFormUploader(code)} onSubmit={onSubmit}
            onSaveDraft={allowDrafts ? onSaveDraft : undefined} savingDraft={savingDraft}
          />
        </div>
      )}
      <p className="mt-8 text-center text-xs text-muted-foreground">Form by {organizer.name} · Powered by Event Karwalo</p>
    </>,
  );
}
