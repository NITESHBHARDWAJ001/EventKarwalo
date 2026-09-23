import { Link, useParams } from 'react-router-dom';
import { Check, CircleDashed, Clock, XCircle } from 'lucide-react';
import { ApiError } from '@/api/client';
import { BrandMark } from '@/components/Brand';
import { EmptyState, ErrorState, FullScreenLoader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { QrImage } from '@/components/QrImage';
import { cn } from '@/lib/utils';
import { resolveMode, themeStyle } from '@/theme/theme-engine';
import { formatDateRange, formatDateTime } from '@/utils/format';
import { PublicEventView } from './PublicEventView';
import { usePublicEvent, useRegistrationStatus, type RegistrationStatus } from './public.api';

function NotAvailable() {
  return (
    <div className="grid min-h-screen place-items-center px-5">
      <div className="text-center">
        <BrandMark className="mx-auto size-10" />
        <EmptyState title="This event page isn't available">It may not be published yet, or the link may be wrong.</EmptyState>
        <Link to="/" className="text-sm font-medium text-primary hover:underline">Go to Event Karwalo</Link>
      </div>
    </div>
  );
}

export function PublicEventPage() {
  const { slug = '' } = useParams();
  const { data, isPending, isError, error, refetch } = usePublicEvent(slug);

  if (isPending) return <FullScreenLoader />;
  if (isError) {
    return error instanceof ApiError && error.status === 404
      ? <NotAvailable />
      : <ErrorState message="We couldn't load this page. Please try again." onRetry={() => void refetch()} />;
  }
  return <PublicEventView data={data} />;
}

const STEPS: { key: RegistrationStatus[]; label: string }[] = [
  { key: ['received', 'in_review', 'approved'], label: 'Received' },
  { key: ['in_review', 'approved'], label: 'In review' },
  { key: ['approved'], label: 'Approved' },
];

const COPY: Record<RegistrationStatus, { title: string; body: string; tone: string }> = {
  received: { title: 'We have your registration', body: "The organizers will review it soon. Check back here for updates.", tone: 'text-info' },
  in_review: { title: 'Your registration is being reviewed', body: 'The organizers are looking at it now.', tone: 'text-warning' },
  approved: { title: "You're in!", body: 'Your registration is approved. See you at the event.', tone: 'text-success' },
  not_approved: { title: "We couldn't approve this registration", body: 'Please contact the organizers if you think this is a mistake.', tone: 'text-destructive' },
  closed: { title: 'This registration is closed', body: 'It is no longer active. Contact the organizers if you need help.', tone: 'text-muted-foreground' },
};

/** Registrants check where they stand using only their reference code: no account, and no personal data is shown. */
export function RegistrationStatusPage() {
  const { slug = '', ref = '' } = useParams();
  const status = useRegistrationStatus(ref);
  const page = usePublicEvent(slug);

  if (status.isPending) return <FullScreenLoader />;
  const theme = page.data?.theme;

  if (status.isError) {
    return (
      <div className="grid min-h-screen place-items-center px-5" style={theme ? themeStyle(theme) : undefined}>
        <div className="text-center">
          <EmptyState title="We couldn't find that registration">Check the reference code and try again. It looks like <code className="font-mono">XXXX-XXXX-XXXX</code>.</EmptyState>
          <Link to={`/e/${slug}#register`} className="text-sm font-medium text-primary hover:underline">Back to the event</Link>
        </div>
      </div>
    );
  }

  const s = status.data;
  const copy = COPY[s.status];
  const terminalBad = s.status === 'not_approved' || s.status === 'closed';

  return (
    <div className={cn('min-h-screen bg-background px-5 py-12 text-foreground', theme && resolveMode(theme.mode) === 'dark' && 'dark')} style={theme ? themeStyle(theme) : undefined}>
      <div className="mx-auto max-w-lg">
        <Link to={`/e/${slug}`} className="text-sm text-muted-foreground hover:text-foreground">← {s.event.name}</Link>
        <div className="mt-6 rounded-2xl border bg-card p-8 text-center shadow-sm" role="status">
          <span className={cn('mx-auto grid size-14 place-items-center rounded-full bg-muted', copy.tone)}>
            {s.status === 'approved' ? <Check className="size-7" /> : terminalBad ? <XCircle className="size-7" /> : s.status === 'in_review' ? <Clock className="size-7" /> : <CircleDashed className="size-7" />}
          </span>
          <h1 className="mt-4 text-3xl font-semibold">{copy.title}</h1>
          <p className="mt-2 text-muted-foreground">{copy.body}</p>

          {!terminalBad && (
            <ol className="mx-auto mt-8 flex max-w-xs items-center" aria-label="Progress">
              {STEPS.map((st, i) => {
                const reached = st.key.includes(s.status);
                return (
                  <li key={st.label} className="flex flex-1 items-center last:flex-none">
                    <span className="flex flex-col items-center gap-1.5">
                      <span className={cn('grid size-7 place-items-center rounded-full text-xs font-semibold', reached ? 'bg-primary text-primary-foreground' : 'border text-muted-foreground')}>{reached ? <Check className="size-3.5" /> : i + 1}</span>
                      <span className={cn('text-xs', reached ? 'font-medium' : 'text-muted-foreground')}>{st.label}</span>
                    </span>
                    {i < STEPS.length - 1 && <span className={cn('mx-2 mb-5 h-px flex-1', STEPS[i + 1]!.key.includes(s.status) ? 'bg-primary' : 'bg-border')} />}
                  </li>
                );
              })}
            </ol>
          )}

          {s.pass && (
            <div className="mt-8 flex flex-col items-center gap-2 border-t pt-8">
              <QrImage value={s.pass.token} size={240} label={`Your entry pass for ${s.event.name}`} />
              <p className="text-sm font-medium">Your entry pass</p>
              <p className="max-w-xs text-xs text-muted-foreground">Show this code at the entrance. Don't share it: anyone with it can check in as you.</p>
            </div>
          )}

          {s.certificate && (
            <div className="mt-8 flex flex-col items-center gap-3 border-t pt-8">
              <img src={s.certificate.imageUrl} alt="Your certificate" className="w-full max-w-xs rounded-lg border shadow-sm" />
              <p className="text-sm font-medium">Your certificate is ready</p>
              <div className="flex gap-2">
                <Button size="sm" render={<a href={s.certificate.imageUrl} download target="_blank" rel="noopener noreferrer" />} nativeButton={false}>Download</Button>
                <Button size="sm" variant="outline" render={<Link to={`/verify/${s.certificate.verifyCode}`} />} nativeButton={false}>Verify link</Button>
              </div>
            </div>
          )}

          <dl className="mt-8 space-y-3 border-t pt-6 text-left text-sm">
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Reference</dt><dd className="font-mono font-semibold">{s.reference}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Event</dt><dd className="text-right font-medium">{s.event.name}</dd></div>
            {s.event.startsAt && <div className="flex justify-between gap-4"><dt className="text-muted-foreground">When</dt><dd className="text-right">{formatDateRange(s.event.startsAt, null)}</dd></div>}
            {s.event.location && <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Where</dt><dd className="text-right">{s.event.location}</dd></div>}
            <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Registered</dt><dd className="text-right">{formatDateTime(s.submittedAt)}</dd></div>
          </dl>
        </div>
        <div className="mt-6 text-center"><Button variant="ghost" size="sm" onClick={() => void status.refetch()}>Refresh status</Button></div>
      </div>
    </div>
  );
}
