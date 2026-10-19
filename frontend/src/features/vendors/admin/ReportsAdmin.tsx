import { useState } from 'react';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { fmtDate, fmtDateTime, RequestStatusChip } from '@/features/requests/request-ui';
import { apiMessage, rupees } from '../vendor-ui';
import {
  closeRequestAsAdmin, resolveReport, useAdminReports, useAdminRequests, useReportContext,
  type AdminReport, type ReportAction, type ReportContext,
} from '../extras.api';
import { useAdminMutation } from '../vendors.api';

const TARGET_LABEL = { VENDOR: 'Vendor', REQUIREMENT: 'Request', REVIEW: 'Review', CONVERSATION: 'Chat' } as const;

function ContextView({ ctx }: { ctx: ReportContext }) {
  if (ctx.kind === 'VENDOR') return ctx.vendor ? <div className="space-y-1 text-sm"><p><strong>{ctx.vendor.businessName}</strong> ({ctx.vendor.status.toLowerCase()}) · owner {ctx.vendor.owner.name}</p>{ctx.vendor.tagline && <p>{ctx.vendor.tagline}</p>}{ctx.vendor.about && <p className="line-clamp-4 text-muted-foreground">{ctx.vendor.about}</p>}</div> : <Gone />;
  if (ctx.kind === 'REVIEW') return ctx.review ? <div className="space-y-1 text-sm"><p>{ctx.review.rating}/5 by {ctx.review.author} for {ctx.review.vendor}{ctx.review.hidden && ' (hidden)'}</p>{ctx.review.comment && <p>“{ctx.review.comment}”</p>}{ctx.review.vendorReply && <p className="text-muted-foreground">Vendor replied: {ctx.review.vendorReply}</p>}</div> : <Gone />;
  if (ctx.kind === 'REQUIREMENT') return ctx.requirement ? <div className="space-y-1 text-sm"><p><strong>{ctx.requirement.title}</strong> by {ctx.requirement.poster} · {ctx.requirement.pinCode} · {ctx.requirement.status.toLowerCase()}</p>{ctx.requirement.details && <p className="text-muted-foreground">{ctx.requirement.details}</p>}</div> : <Gone />;
  return (
    <div className="space-y-1.5 text-sm">
      <p className="text-xs text-muted-foreground">Last messages of the chat. Looking at this is recorded.</p>
      {ctx.messages.length === 0 ? <p className="text-muted-foreground">No messages.</p> : ctx.messages.map((m, i) => <p key={i}><strong>{m.from}:</strong> {m.body} <span className="text-xs text-muted-foreground">{fmtDateTime(m.at)}</span></p>)}
    </div>
  );
}
const Gone = () => <p className="text-sm text-muted-foreground">This has been removed.</p>;

function actionsFor(t: AdminReport['targetType']): [ReportAction, string][] {
  switch (t) {
    case 'VENDOR': return [['NONE', 'No action'], ['HIDE_VENDOR', 'Hide the vendor'], ['BLOCK_VENDOR', 'Block the vendor']];
    case 'REVIEW': return [['NONE', 'No action'], ['HIDE_REVIEW', 'Hide the review']];
    case 'REQUIREMENT': return [['NONE', 'No action'], ['CLOSE_REQUEST', 'Close the request']];
    default: return [['NONE', 'No action']];
  }
}

function ReportRow({ r }: { r: AdminReport }) {
  const [open, setOpen] = useState(false);
  const ctx = useReportContext(open ? r.id : null);
  const resolve = useAdminMutation(resolveReport);
  const [action, setAction] = useState<ReportAction>('NONE');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const done = (outcome: 'RESOLVED' | 'DISMISSED') => resolve.mutate({ id: r.id, outcome, note: note.trim(), action: outcome === 'DISMISSED' ? 'NONE' : action }, { onError: (e) => setError(apiMessage(e, 'Could not save.')) });
  return (
    <li className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold"><span className="mr-2 rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{TARGET_LABEL[r.targetType]}</span>{r.reasonLabel}</p>
        <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', r.status === 'OPEN' ? 'bg-warning/15 text-warning' : 'bg-muted text-muted-foreground')}>{r.status === 'OPEN' ? 'Open' : r.status === 'RESOLVED' ? 'Resolved' : 'Dismissed'}</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Reported by {r.reporter} on {fmtDate(r.createdAt)}</p>
      {r.details && <p className="mt-2 rounded-md bg-muted px-3 py-2 text-sm">{r.details}</p>}
      {r.resolutionNote && <p className="mt-2 text-sm text-muted-foreground">Decision: {r.resolutionNote}</p>}
      <div className="mt-3"><Button size="sm" variant="outline" onClick={() => setOpen((o) => !o)}>{open ? 'Hide' : 'Look at it'}</Button></div>
      {open && (
        <div className="mt-3 space-y-4 border-t pt-3">
          {ctx.isPending ? <ListSkeleton rows={1} /> : ctx.isError ? <ErrorState message="Could not load it." onRetry={() => void ctx.refetch()} /> : <ContextView ctx={ctx.data} />}
          {r.status === 'OPEN' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Action">
                {actionsFor(r.targetType).map(([k, label]) => (
                  <button key={k} type="button" role="radio" aria-checked={action === k} onClick={() => setAction(k)}
                    className={cn('rounded-full border px-3 py-1 text-sm', action === k ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>{label}</button>
                ))}
              </div>
              <Textarea aria-label="Note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (the vendor sees it if you hide or block them)" />
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <div className="flex gap-2"><Button size="sm" disabled={resolve.isPending} onClick={() => done('RESOLVED')}>Resolve</Button><Button size="sm" variant="outline" disabled={resolve.isPending} onClick={() => done('DISMISSED')}>Dismiss</Button></div>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function ReportsAdmin() {
  const [status, setStatus] = useState<'OPEN' | 'RESOLVED' | 'DISMISSED'>('OPEN');
  const q = useAdminReports(status);
  return (
    <section>
      <h2 className="mb-3 text-xl font-semibold">Reports</h2>
      <p className="mb-4 text-sm text-muted-foreground">People flag vendors, requests, reviews and chats here. Decide, and the reporter is told it was looked at.</p>
      <div className="mb-4 flex gap-1.5" role="tablist" aria-label="Report status">
        {([['OPEN', 'Open'], ['RESOLVED', 'Resolved'], ['DISMISSED', 'Dismissed']] as const).map(([s, label]) => (
          <button key={s} type="button" role="tab" aria-selected={status === s} onClick={() => setStatus(s)}
            className={cn('rounded-full border px-3 py-1 text-sm font-medium', status === s ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>{label}</button>
        ))}
      </div>
      {q.isPending && <ListSkeleton rows={2} />}
      {q.isError && <ErrorState message="Could not load reports." onRetry={() => void q.refetch()} />}
      {q.data && (q.data.length === 0 ? <EmptyState title={status === 'OPEN' ? 'Nothing to look at' : 'Nothing here'}>{status === 'OPEN' ? 'New reports show up here.' : 'Decided reports are listed here.'}</EmptyState> : <ul className="space-y-3">{q.data.map((r) => <ReportRow key={r.id} r={r} />)}</ul>)}
    </section>
  );
}

export function RequestsAdmin() {
  const [status, setStatus] = useState('OPEN');
  const [text, setText] = useState('');
  const q = useAdminRequests(status, text);
  const close = useAdminMutation(closeRequestAsAdmin);
  const [closing, setClosing] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <section>
      <h2 className="mb-3 text-xl font-semibold">Requests</h2>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Request status">
          {([['OPEN', 'Open'], ['AWARDED', 'Awarded'], ['CLOSED', 'Closed'], ['EXPIRED', 'Expired'], ['', 'All']] as const).map(([s, label]) => (
            <button key={label} type="button" role="tab" aria-selected={status === s} onClick={() => setStatus(s)}
              className={cn('rounded-full border px-3 py-1 text-sm font-medium', status === s ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>{label}</button>
          ))}
        </div>
        <Input aria-label="Search requests" className="ml-auto w-full sm:w-64" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search title or poster" />
      </div>
      {q.isPending && <ListSkeleton rows={3} />}
      {q.isError && <ErrorState message="Could not load requests." onRetry={() => void q.refetch()} />}
      {q.data && (q.data.length === 0 ? <EmptyState art="search" title="No requests here">Try another tab or search.</EmptyState> : (
        <ul className="space-y-2">
          {q.data.map((r) => (
            <li key={r.id} className="rounded-xl border bg-card p-3 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">{r.title}<RequestStatusChip status={r.status} /></p>
                  <p className="text-xs text-muted-foreground">{r.category} · {r.poster} · {r.city ?? r.pinCode} · event {fmtDate(r.eventDate)} · {r.bids} bid{r.bids === 1 ? '' : 's'}{r.budgetMax != null && ` · up to ${rupees(r.budgetMax)}`}</p>
                </div>
                {r.status === 'OPEN' && <Button size="sm" variant="outline" onClick={() => { setClosing(r.id); setReason(''); setError(null); }}>Close</Button>}
              </div>
              {closing === r.id && (
                <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => {
                  e.preventDefault();
                  close.mutate({ id: r.id, reason: reason.trim() }, { onSuccess: () => setClosing(null), onError: (er) => setError(apiMessage(er, 'Could not close.')) });
                }}>
                  <Input aria-label="Reason" className="min-w-56 flex-1" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why? The poster and bidders are told." />
                  <Button type="submit" size="sm" variant="destructive" disabled={close.isPending || reason.trim().length < 3}>Close request</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setClosing(null)}>Cancel</Button>
                  {error && <p role="alert" className="basis-full text-sm text-destructive">{error}</p>}
                </form>
              )}
            </li>
          ))}
        </ul>
      ))}
    </section>
  );
}
