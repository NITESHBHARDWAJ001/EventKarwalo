import { useState } from 'react';
import { FileText, ShieldCheck } from 'lucide-react';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { fmtDateTime } from '@/features/requests/request-ui';
import { cn } from '@/lib/utils';
import { apiMessage } from '../vendor-ui';
import { DOC_LABEL, ENTITY_OPTIONS, KYC_STATUS, openKycDocument, useDecideKyc, useKycAdminDetail, useKycQueue, type KycQueueItem, type KycStatus } from '../kyc.api';

const FILTERS: [string, string][] = [['SUBMITTED', 'To review'], ['CHANGES_REQUESTED', 'Sent back'], ['APPROVED', 'Approved'], ['REJECTED', 'Not approved'], ['', 'All']];
const entityLabel = (id: string | null) => ENTITY_OPTIONS.find((o) => o.id === id)?.label ?? '—';

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-sm font-medium break-words">{value || '—'}</dd></div>;
}

/** One submission in full: the details, the documents, and the decision. Opening it is written to the audit log. */
function ReviewDialog({ vendorId, onClose }: { vendorId: string; onClose: () => void }) {
  const q = useKycAdminDetail(vendorId);
  const decide = useDecideKyc();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const d = q.data;
  const act = (decision: 'APPROVE' | 'REJECT' | 'REQUEST_CHANGES') => {
    if (decision !== 'APPROVE' && note.trim().length < 3) return setError('Say what is wrong so the vendor can fix it.');
    setError(null);
    decide.mutate({ vendorId, decision, note: note.trim() }, { onSuccess: onClose, onError: (e) => setError(apiMessage(e, 'Could not save the decision.')) });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{d?.businessName ?? 'Verification'}</DialogTitle>
          <DialogDescription>{d ? `${d.owner.name} · ${d.owner.email}` : 'Loading…'}</DialogDescription>
        </DialogHeader>
        {q.isPending && <ListSkeleton rows={3} />}
        {q.isError && <ErrorState message="Could not load this submission." onRetry={() => void q.refetch()} />}
        {d && (
          <div className="space-y-5">
            <p><span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', KYC_STATUS[d.status].cls)}>{KYC_STATUS[d.status].label}</span>{d.submittedAt && <span className="ml-2 text-xs text-muted-foreground">submitted {fmtDateTime(d.submittedAt)}</span>}</p>
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <Row label="Type of business" value={entityLabel(d.entityType)} />
              <Row label="Legal name" value={d.legalName} />
              <Row label="PAN" value={d.pan && <span className="font-mono tracking-wide">{d.pan}</span>} />
              <Row label="GSTIN" value={d.gstin && <span className="font-mono tracking-wide">{d.gstin}</span>} />
              <div className="sm:col-span-2"><Row label="Registered address" value={[d.addressLine, d.city, d.state, d.pinCode].filter(Boolean).join(', ')} /></div>
              <Row label="Contact person" value={d.contactName} />
              <Row label="Mobile" value={d.contactPhone} />
              <Row label="Email" value={d.contactEmail} />
              <Row label="Payout account" value={d.payout ? `${d.payout.holderName} · ${d.payout.hint}` : 'Not added yet'} />
            </dl>

            <div>
              <h3 className="mb-2 text-sm font-semibold">Documents</h3>
              <ul className="space-y-2">
                {d.requiredDocs.map((kind) => {
                  const doc = d.documents.find((x) => x.kind === kind);
                  return (
                    <li key={kind} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
                      <span className="flex items-center gap-2"><FileText className="size-4 text-muted-foreground" />{DOC_LABEL[kind]}{!doc && <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive">Missing</span>}</span>
                      {doc && <Button size="sm" variant="outline" onClick={() => { setOpenError(null); openKycDocument(`/platform/marketplace/kyc/${vendorId}/documents/${doc.id}`).catch((e) => setOpenError(apiMessage(e))); }}>Open {doc.fileName.length > 24 ? `${doc.fileName.slice(0, 21)}…` : doc.fileName}</Button>}
                    </li>
                  );
                })}
              </ul>
              {openError && <p role="alert" className="mt-2 text-xs text-destructive">{openError}</p>}
              <p className="mt-2 text-xs text-muted-foreground">Opening a document is recorded in the audit log.</p>
            </div>

            {d.reviewNote && d.status !== 'SUBMITTED' && <p className="rounded-md bg-muted px-3 py-2 text-sm"><strong>Last note:</strong> {d.reviewNote}</p>}

            {d.status === 'SUBMITTED' ? (
              <div className="space-y-3 border-t pt-4">
                <Textarea aria-label="Note for the vendor" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the vendor. Needed unless you approve." />
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="destructive" disabled={decide.isPending} onClick={() => act('REJECT')}>Reject</Button>
                  <Button variant="outline" disabled={decide.isPending} onClick={() => act('REQUEST_CHANGES')}>Ask for changes</Button>
                  <Button disabled={decide.isPending} onClick={() => act('APPROVE')}><ShieldCheck /> Approve</Button>
                </div>
              </div>
            ) : <p className="border-t pt-3 text-sm text-muted-foreground">Only a submitted verification can be decided.</p>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function QueueRow({ k, onOpen }: { k: KycQueueItem; onOpen: () => void }) {
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4 shadow-sm">
      <div className="min-w-0 flex-1 basis-56">
        <p className="flex flex-wrap items-center gap-2 font-semibold">{k.businessName}<span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', KYC_STATUS[k.status as KycStatus].cls)}>{KYC_STATUS[k.status as KycStatus].label}</span></p>
        <p className="text-sm text-muted-foreground">{k.legalName ?? 'No legal name yet'} · {entityLabel(k.entityType)} · {k.documents} document{k.documents === 1 ? '' : 's'}</p>
        <p className="text-xs text-muted-foreground">{k.owner}{k.submittedAt && ` · submitted ${fmtDateTime(k.submittedAt)}`}</p>
      </div>
      <Button size="sm" variant={k.status === 'SUBMITTED' ? 'default' : 'outline'} onClick={onOpen}>{k.status === 'SUBMITTED' ? 'Review' : 'View'}</Button>
    </li>
  );
}

/** Vendors who have sent their details, waiting for a decision. */
export function KycAdmin() {
  const [status, setStatus] = useState('SUBMITTED');
  const q = useKycQueue(status);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section>
      <h2 className="text-xl font-semibold">Vendor verification</h2>
      <p className="mt-1 text-sm text-muted-foreground">Check each vendor's details and documents. Approved vendors can send quotations and receive payouts.</p>
      <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Verification status">
        {FILTERS.map(([s, label]) => (
          <button key={label} type="button" role="tab" aria-selected={status === s} onClick={() => setStatus(s)}
            className={cn('rounded-full border px-3 py-1 text-sm font-medium', status === s ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>{label}</button>
        ))}
      </div>
      <div className="mt-5">
        {q.isPending && <ListSkeleton rows={3} />}
        {q.isError && <ErrorState message="Could not load verifications." onRetry={() => void q.refetch()} />}
        {q.data && (q.data.length === 0
          ? <EmptyState title={status === 'SUBMITTED' ? 'Nothing to review' : 'Nothing here'}>{status === 'SUBMITTED' ? 'When a vendor sends their verification it shows up here.' : 'Try another tab.'}</EmptyState>
          : <ul className="space-y-3">{q.data.map((k) => <QueueRow key={k.vendorId} k={k} onOpen={() => setOpen(k.vendorId)} />)}</ul>)}
      </div>
      {open && <ReviewDialog vendorId={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
