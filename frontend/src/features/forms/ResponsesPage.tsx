import { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Download, Plus, Search } from 'lucide-react';
import { ApiError } from '@/api/client';
import { EmptyState, ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useOrg } from '@/hooks/useOrg';
import { useDebounce } from '@/hooks/useDebounce';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/format';
import { AnswerValue, SUBMISSION_STATUS, answerText } from './answers';
import { isLayoutType } from './engine/form-definition';
import { FormRenderer } from './FormRenderer';
import { staffUploader } from './upload';
import { PassPanel } from '@/features/qr/PassPanel';
import {
  downloadCsv, exportUrl, useAddSubmission, useForm, useForms, useSetSubmissionStatus, useSetParticipantType, useSubmissions,
  type Submission, type SubmissionStatus,
} from './forms.api';

const FILTERS: { value: SubmissionStatus | undefined; label: string }[] = [
  { value: undefined, label: 'All' },
  { value: 'SUBMITTED', label: 'New' },
  { value: 'UNDER_REVIEW', label: 'In review' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'ARCHIVED', label: 'Archived' },
];

function StatusPill({ status }: { status: SubmissionStatus }) {
  const m = SUBMISSION_STATUS[status];
  return <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium', m.tone)}>{m.label}</span>;
}

export function ResponsesPage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const [params, setParams] = useSearchParams();
  const allowed = can(PERMISSIONS.SUBMISSION_VIEW, eventId);
  const forms = useForms(org.id, eventId, allowed);
  const formId = params.get('form') ?? forms.data?.[0]?.id;
  const form = useForm(org.id, eventId, formId ?? '');

  const [status, setStatus] = useState<SubmissionStatus | undefined>();
  const [ptype, setPtype] = useState<NonNullable<Submission['participantType']> | ''>('');
  const [search, setSearch] = useState('');
  const q = useDebounce(search.trim(), 300);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Submission | null>(null);
  const [adding, setAdding] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const subs = useSubmissions(org.id, eventId, formId, { status, participantType: ptype || undefined, q: q || undefined, page });
  const setSubStatus = useSetSubmissionStatus(org.id, eventId, formId ?? '');
  const setType = useSetParticipantType(org.id, eventId, formId ?? '');

  const definition = form.data?.publishedDefinition ?? form.data?.definition;
  const questions = useMemo(() => (definition?.fields ?? []).filter((f) => !isLayoutType(f.type) && !['password', 'signature'].includes(f.type)), [definition]);
  const columns = questions.slice(0, 3);

  if (!allowed) return <PermissionDenied />;
  if (forms.isPending) return <ListSkeleton />;
  if (forms.isError) return <ErrorState message={forms.error.message} onRetry={() => void forms.refetch()} />;
  if (forms.data.length === 0) {
    return <div className="rounded-xl border bg-card shadow-sm"><EmptyState title="No forms yet">Create a form first — its responses will show up here.</EmptyState></div>;
  }

  const canApprove = can(PERMISSIONS.REGISTRATION_APPROVE, eventId);
  const canReject = can(PERMISSIONS.REGISTRATION_REJECT, eventId);
  const canEdit = can(PERMISSIONS.SUBMISSION_UPDATE, eventId);
  const published = form.data?.publishedDefinition;
  const totalPages = subs.data ? Math.max(1, Math.ceil(subs.data.total / subs.data.pageSize)) : 1;

  const changeStatus = (s: Submission, next: SubmissionStatus) =>
    setSubStatus.mutate({ id: s.id, status: next }, { onSuccess: (r) => setOpen((cur) => (cur?.id === s.id ? r.submission : cur)) });

  const actions: { to: SubmissionStatus; label: string; show: boolean; variant?: 'default' | 'outline' | 'destructive' }[] = open ? [
    { to: 'APPROVED', label: 'Approve', show: canApprove && open.status !== 'APPROVED', variant: 'default' },
    { to: 'REJECTED', label: 'Reject', show: canReject && open.status !== 'REJECTED', variant: 'destructive' },
    { to: 'UNDER_REVIEW', label: 'Mark in review', show: canEdit && open.status !== 'UNDER_REVIEW', variant: 'outline' },
    { to: 'ARCHIVED', label: 'Archive', show: canEdit && open.status !== 'ARCHIVED', variant: 'outline' },
  ] : [];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Responses</h2>
          <p className="mt-1 text-sm text-muted-foreground">Review, approve and export what people submit.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && <Button variant="outline" disabled={!published} onClick={() => setAdding(true)} title={published ? undefined : 'Publish the form first'}><Plus /> Add response</Button>}
          {can(PERMISSIONS.SUBMISSION_EXPORT, eventId) && formId && (
            <Button variant="outline" onClick={() => { setExportError(null); downloadCsv(exportUrl(org.id, eventId, formId), `${form.data?.name ?? 'responses'}.csv`).catch(() => setExportError('Export failed. Please try again.')); }}>
              <Download /> Export CSV
            </Button>
          )}
        </div>
      </div>
      {exportError && <p role="alert" className="mt-2 text-sm text-destructive">{exportError}</p>}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        {forms.data.length > 1 && (
          <select aria-label="Form" className="h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm" value={formId}
            onChange={(e) => { setParams({ form: e.target.value }); setPage(1); setStatus(undefined); }}>
            {forms.data.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        )}
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search responses" className="pl-8" placeholder="Search responses" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <select aria-label="Filter by who they are" value={ptype} onChange={(e) => { setPtype(e.target.value as typeof ptype); setPage(1); }} className="h-9 rounded-lg border border-input bg-transparent px-2 text-sm">
          <option value="">Everyone</option>
          {(['ATTENDEE', 'VOLUNTEER', 'PERFORMER', 'SPEAKER', 'JUDGE'] as const).map((t) => <option key={t} value={t}>{t.charAt(0) + t.slice(1).toLowerCase()}s</option>)}
        </select>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
          {FILTERS.map((f) => (
            <button key={f.label} aria-pressed={status === f.value} onClick={() => { setStatus(f.value); setPage(1); }}
              className={cn('rounded-full border px-3 py-1 text-sm transition-colors', status === f.value ? 'border-primary bg-primary/10 font-medium text-primary' : 'hover:bg-muted')}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4">
        {subs.isPending && <ListSkeleton />}
        {subs.isError && <ErrorState message={subs.error.message} onRetry={() => void subs.refetch()} />}
        {subs.data && subs.data.total === 0 && (
          <div className="rounded-xl border bg-card shadow-sm">
            <EmptyState title={q || status || ptype ? 'No matching responses' : 'No responses yet'}>
              {q || status || ptype ? 'Try a different search or filter.' : 'Once people register or submit this form, their responses will appear here.'}
            </EmptyState>
          </div>
        )}
        {subs.data && subs.data.total > 0 && (
          <div className={cn('overflow-x-auto rounded-xl border bg-card shadow-sm transition-opacity', subs.isFetching && 'opacity-70')}>
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="border-b text-left text-xs tracking-wide text-muted-foreground uppercase">
                  <th className="px-4 py-3 font-medium">Submitted</th>
                  {columns.map((c) => <th key={c.id} className="px-4 py-3 font-medium">{c.label}</th>)}
                  <th className="px-4 py-3 font-medium">Joining as</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {subs.data.items.map((s) => (
                  <tr key={s.id} tabIndex={0} onClick={() => setOpen(s)} onKeyDown={(e) => e.key === 'Enter' && setOpen(s)} className="cursor-pointer hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none">
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{formatDateTime(s.submittedAt)}</td>
                    {columns.map((c) => <td key={c.id} className="max-w-56 truncate px-4 py-3">{answerText(c, s.data[c.key]) || <span className="text-muted-foreground">—</span>}</td>)}
                    <td className="px-4 py-3 text-muted-foreground">{s.participantType ? s.participantType.charAt(0) + s.participantType.slice(1).toLowerCase() : 'Attendee'}</td>
                    <td className="px-4 py-3"><StatusPill status={s.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {subs.data && subs.data.total > subs.data.pageSize && (
          <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
            <span>{subs.data.total} responses</span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <span className="tabular-nums">{page} / {totalPages}</span>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        )}
      </div>

      {/* Detail */}
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-3">Response <StatusPill status={open.status} /></DialogTitle>
                <DialogDescription>
                  Submitted {formatDateTime(open.submittedAt)}{open.metadata?.source === 'staff' ? ' · entered by staff' : ''} · form v{open.formVersion}
                </DialogDescription>
              </DialogHeader>
              <dl className="space-y-4">
                {questions.filter((f) => open.data[f.key] !== undefined).map((f) => (
                  <div key={f.id}>
                    <dt className="text-xs font-medium text-muted-foreground">{f.label}</dt>
                    <dd className="mt-0.5 text-sm"><AnswerValue field={f} value={open.data[f.key]} /></dd>
                  </div>
                ))}
              </dl>
              {form.data?.purpose === 'REGISTRATION' && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                  <div className="min-w-0">
                    <label htmlFor="ptype" className="text-sm font-medium">Joining as</label>
                    <p className="text-xs text-muted-foreground">Decides which updates and cards this person sees in their portal.</p>
                  </div>
                  <select id="ptype" disabled={!canEdit || setType.isPending} value={open.participantType ?? 'ATTENDEE'}
                    onChange={(e) => setType.mutate({ id: open.id, participantType: e.target.value as NonNullable<Submission['participantType']> }, { onSuccess: () => setOpen({ ...open, participantType: e.target.value as NonNullable<Submission['participantType']> }) })}
                    className="h-9 rounded-lg border border-input bg-transparent px-2 text-sm">
                    {(['ATTENDEE', 'VOLUNTEER', 'PERFORMER', 'SPEAKER', 'JUDGE'] as const).map((t) => <option key={t} value={t}>{t.charAt(0) + t.slice(1).toLowerCase()}</option>)}
                  </select>
                </div>
              )}
              <PassPanel eventId={eventId} subjectType="SUBMISSION" subjectId={open.id} eligible={open.status === 'APPROVED'} hint="A pass is issued when the registration is approved." />
              {setSubStatus.isError && <p role="alert" className="text-sm text-destructive">{setSubStatus.error instanceof ApiError ? setSubStatus.error.message : 'Could not update status.'}</p>}
              <div className="flex flex-wrap gap-2 border-t pt-4">
                {actions.filter((a) => a.show).map((a) => (
                  <Button key={a.to} variant={a.variant} size="sm" disabled={setSubStatus.isPending} onClick={() => changeStatus(open, a.to)}>{a.label}</Button>
                ))}
                {actions.every((a) => !a.show) && <p className="text-sm text-muted-foreground">You can view this response but not change its status.</p>}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {published && formId && <AddResponseDialog open={adding} onOpenChange={setAdding} formId={formId} definition={published} />}
    </div>
  );
}

function AddResponseDialog({ open, onOpenChange, formId, definition }: {
  open: boolean; onOpenChange: (o: boolean) => void; formId: string; definition: NonNullable<ReturnType<typeof useForm>['data']>['definition'];
}) {
  const { eventId = '' } = useParams();
  const { org } = useOrg();
  const add = useAddSubmission(org.id, eventId, formId);
  const [serverErrors, setServerErrors] = useState<Record<string, string> | undefined>();
  const [message, setMessage] = useState<string | null>(null);

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setServerErrors(undefined); setMessage(null); add.reset(); } }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add a response</DialogTitle>
          <DialogDescription>Enter answers on someone's behalf, for example from a paper form.</DialogDescription>
        </DialogHeader>
        {message && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{message}</p>}
        <FormRenderer
          definition={definition} submitting={add.isPending} submitLabel="Add response" serverErrors={serverErrors} upload={staffUploader(org.id, eventId)}
          onSubmit={(data) => {
            setMessage(null);
            add.mutate(data, {
              onSuccess: () => onOpenChange(false),
              onError: (e) => {
                if (e instanceof ApiError && e.code === 'SUBMISSION_INVALID') setServerErrors(e.details as Record<string, string>);
                setMessage(e instanceof ApiError ? e.message : 'Could not add the response.');
              },
            });
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

