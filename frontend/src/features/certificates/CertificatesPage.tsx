import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Award, Ban, ImagePlus, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { ApiError } from '@/api/client';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState, ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { ImageField } from '@/components/ImageField';
import { PERMISSIONS } from '@/config/permissions';
import { useCollections } from '@/features/collections/collections.api';
import { useEvent } from '@/features/events/events.api';
import { useForms } from '@/features/forms/forms.api';
import { staffUploader } from '@/features/forms/upload';
import { useOrg } from '@/hooks/useOrg';
import { cn } from '@/lib/utils';
import { renderAndUpload } from './certificate-render';
import {
  useAttachImage, useCreateTemplate, useDeleteTemplate, useEligible, useIssueCertificate,
  useIssuedCertificates, useRevokeCertificate, useTemplates,
  type SubjectType, type TemplateSummary,
} from './certificates.api';

const selectClass = 'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

function NewTemplateDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (templateId: string) => void }) {
  const { eventId = '' } = useParams();
  const { org } = useOrg();
  const create = useCreateTemplate(org.id, eventId);
  const [name, setName] = useState('');
  const [backgroundUrl, setBackgroundUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reset = () => { setName(''); setBackgroundUrl(null); setError(null); };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Give the template a name.');
    if (!backgroundUrl) return setError('Upload a background image.');
    create.mutate(
      { name: name.trim(), backgroundUrl, orientation: 'landscape', fields: [{ id: 'name', kind: 'placeholder', placeholder: 'name', x: 50, y: 55, fontSize: 48, fontFamily: 'fraunces', color: '#1F2A44', align: 'center', bold: true }] },
      { onSuccess: (t) => { onOpenChange(false); reset(); onCreated(t.id); }, onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not create the template.') },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="space-y-5" noValidate>
          <DialogHeader>
            <DialogTitle>New certificate template</DialogTitle>
            <DialogDescription>Upload a background, then position the fields on the next screen.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="ct-name">Template name</Label>
            <Input id="ct-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Participation certificate" />
          </div>
          <ImageField label="Background" aspect="wide" value={backgroundUrl} onChange={setBackgroundUrl} upload={staffUploader(org.id, eventId)} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create & position fields'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function IssueDialog({ open, onOpenChange, templates }: { open: boolean; onOpenChange: (o: boolean) => void; templates: TemplateSummary[] }) {
  const { eventId = '' } = useParams();
  const { org } = useOrg();
  const event = useEvent(org.id, eventId);
  const forms = useForms(org.id, eventId, open);
  const collections = useCollections(org.id, eventId, open);
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '');
  const [subjectType, setSubjectType] = useState<SubjectType>('SUBMISSION');
  const [sourceId, setSourceId] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failures, setFailures] = useState<string[]>([]);

  const eligible = useEligible(org.id, eventId, templateId, subjectType, sourceId, open && Boolean(templateId) && Boolean(sourceId));
  const issue = useIssueCertificate(org.id, eventId);
  const attachImage = useAttachImage(org.id, eventId);
  const template = templates.find((t) => t.id === templateId);
  const publishedForms = (forms.data ?? []).filter((f) => f.status === 'PUBLISHED');

  const reset = () => { setSourceId(''); setSelected(new Set()); setProgress(null); setFailures([]); };

  const toggle = (id: string) => setSelected((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  const issuable = (eligible.data ?? []).filter((p) => !p.alreadyIssued);
  const allSelected = issuable.length > 0 && issuable.every((p) => selected.has(p.subjectId));

  const runIssue = async () => {
    if (!template) return;
    const people = issuable.filter((p) => selected.has(p.subjectId));
    setProgress({ done: 0, total: people.length });
    setFailures([]);
    const upload = staffUploader(org.id, eventId);
    const dateStr = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
    const errors: string[] = [];
    for (const person of people) {
      try {
        const cert = await issue.mutateAsync({ templateId, subjectType, subjectId: person.subjectId });
        const imageUrl = await renderAndUpload(template.backgroundUrl, template.fields ?? [], { name: person.name, eventName: event.data?.event.name ?? '', orgName: org.name, date: dateStr }, upload);
        await attachImage.mutateAsync({ certificateId: cert.id, imageUrl });
      } catch (e) {
        errors.push(`${person.name}: ${e instanceof ApiError || e instanceof Error ? e.message : 'failed'}`);
      }
      setProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
    }
    setFailures(errors);
    void eligible.refetch();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Issue certificates</DialogTitle>
          <DialogDescription>Pick a template and who should receive it.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Template</Label>
            <select className={selectClass} value={templateId} onChange={(e) => { setTemplateId(e.target.value); reset(); }}>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Recipients from</Label>
              <select className={selectClass} value={subjectType} onChange={(e) => { setSubjectType(e.target.value as SubjectType); setSourceId(''); setSelected(new Set()); }}>
                <option value="SUBMISSION">A form's responses</option>
                <option value="RECORD">A data collection</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>{subjectType === 'SUBMISSION' ? 'Form' : 'Collection'}</Label>
              <select className={selectClass} value={sourceId} onChange={(e) => { setSourceId(e.target.value); setSelected(new Set()); }}>
                <option value="">Choose…</option>
                {subjectType === 'SUBMISSION'
                  ? publishedForms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)
                  : (collections.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>

          {sourceId && (
            <div className="rounded-lg border">
              {eligible.isPending ? (
                <div className="p-3"><Skeleton className="h-24 w-full" /></div>
              ) : (eligible.data ?? []).length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">No approved recipients found yet.</p>
              ) : (
                <>
                  <label className="flex items-center gap-2 border-b bg-muted/40 px-3 py-2 text-sm">
                    <input type="checkbox" className="accent-[var(--ek-primary)]" checked={allSelected} disabled={issuable.length === 0} onChange={(e) => setSelected(e.target.checked ? new Set(issuable.map((p) => p.subjectId)) : new Set())} />
                    Select all not yet issued ({issuable.length})
                  </label>
                  <ul className="max-h-56 space-y-0 overflow-y-auto">
                    {(eligible.data ?? []).map((p) => (
                      <li key={p.subjectId} className={cn('flex items-center justify-between gap-2 px-3 py-2 text-sm', p.alreadyIssued && 'text-muted-foreground')}>
                        <label className="flex min-w-0 flex-1 items-center gap-2">
                          <input type="checkbox" className="accent-[var(--ek-primary)]" checked={p.alreadyIssued || selected.has(p.subjectId)} disabled={p.alreadyIssued} onChange={() => toggle(p.subjectId)} />
                          <span className="truncate">{p.name}</span>
                        </label>
                        {p.alreadyIssued && <span className="shrink-0 text-xs">Already issued</span>}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {progress && (
            <p className="text-sm text-muted-foreground" role="status">
              {progress.done < progress.total ? `Issuing… ${progress.done} of ${progress.total}` : `Done: ${progress.total - failures.length} of ${progress.total} issued.`}
            </p>
          )}
          {failures.length > 0 && (
            <ul className="max-h-24 space-y-1 overflow-y-auto text-xs text-destructive">
              {failures.map((f, i) => <li key={i} role="alert">{f}</li>)}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Close</Button>
          <Button type="button" disabled={selected.size === 0 || Boolean(progress && progress.done < progress.total)} onClick={() => void runIssue()}>
            {progress && progress.done < progress.total ? 'Issuing…' : `Issue ${selected.size || ''} certificate${selected.size === 1 ? '' : 's'}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CertificatesPage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const event = useEvent(org.id, eventId);
  const templates = useTemplates(org.id, eventId, can(PERMISSIONS.CERTIFICATE_GENERATE, eventId));
  const issued = useIssuedCertificates(org.id, eventId, { q: '', page: 1 }, can(PERMISSIONS.CERTIFICATE_ISSUE, eventId));
  const deleteTemplate = useDeleteTemplate(org.id, eventId);
  const revoke = useRevokeCertificate(org.id, eventId);
  const [creating, setCreating] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [toDelete, setToDelete] = useState<TemplateSummary | null>(null);
  const [toRevoke, setToRevoke] = useState<string | null>(null);

  if (!can(PERMISSIONS.CERTIFICATE_GENERATE, eventId) && !can(PERMISSIONS.CERTIFICATE_ISSUE, eventId)) return <PermissionDenied />;
  if (event.data && !event.data.features.certificates_enabled) return <EmptyState title="Certificates are turned off for this event">Turn the module on from Settings → Modules to use it.</EmptyState>;

  const canManageTemplates = can(PERMISSIONS.CERTIFICATE_GENERATE, eventId);
  const canIssue = can(PERMISSIONS.CERTIFICATE_ISSUE, eventId);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Certificates</h2>
          <p className="mt-1 text-sm text-muted-foreground">Design templates and issue verifiable certificates to participants.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canIssue && (templates.data?.length ?? 0) > 0 && <Button variant="outline" onClick={() => setIssuing(true)}><Award /> Issue certificates</Button>}
          {canManageTemplates && <Button onClick={() => setCreating(true)}><Plus /> New template</Button>}
        </div>
      </div>

      <section>
        <h3 className="text-sm font-semibold text-muted-foreground">Templates</h3>
        <div className="mt-3">
          {templates.isPending && <ListSkeleton rows={2} />}
          {templates.isError && <ErrorState message={templates.error.message} onRetry={() => void templates.refetch()} />}
          {templates.data?.length === 0 && (
            <div className="rounded-xl border bg-card shadow-sm">
              <EmptyState title="No templates yet" action={canManageTemplates ? <Button onClick={() => setCreating(true)}><Plus /> Create a template</Button> : undefined}>
                Upload a background image and place fields like the recipient's name.
              </EmptyState>
            </div>
          )}
          {templates.data && templates.data.length > 0 && (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {templates.data.map((t) => (
                <li key={t.id} className="overflow-hidden rounded-xl border bg-card shadow-sm">
                  <Link to={`templates/${t.id}`} className="block aspect-video bg-muted"><img src={t.backgroundUrl} alt="" className="size-full object-cover" /></Link>
                  <div className="flex items-center gap-2 p-3">
                    <div className="min-w-0 flex-1">
                      <Link to={`templates/${t.id}`} className="truncate font-medium hover:text-primary">{t.name}</Link>
                      <p className="text-xs text-muted-foreground">{t._count.certificates} issued</p>
                    </div>
                    {canManageTemplates && <Button variant="ghost" size="icon-sm" aria-label={`Delete ${t.name}`} onClick={() => setToDelete(t)}><Trash2 /></Button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {canIssue && (
        <section>
          <h3 className="text-sm font-semibold text-muted-foreground">Issued certificates</h3>
          <div className="mt-3">
            {issued.isPending && <ListSkeleton rows={3} />}
            {issued.isError && <ErrorState message={issued.error.message} onRetry={() => void issued.refetch()} />}
            {issued.data?.items.length === 0 && (
              <div className="rounded-xl border bg-card shadow-sm">
                <EmptyState title="No certificates issued yet">Use “Issue certificates” once you have a template.</EmptyState>
              </div>
            )}
            {issued.data && issued.data.items.length > 0 && (
              <ul className="space-y-2">
                {issued.data.items.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card p-3 shadow-sm">
                    {c.imageUrl ? <img src={c.imageUrl} alt="" className="h-12 w-20 shrink-0 rounded object-cover" /> : <span className="grid h-12 w-20 shrink-0 place-items-center rounded bg-muted"><ImagePlus className="size-4 text-muted-foreground" /></span>}
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="truncate font-medium">{c.recipientName}</p>
                      <p className="text-xs text-muted-foreground">{c.template.name}</p>
                    </div>
                    {c.revokedAt ? (
                      <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">Revoked</span>
                    ) : (
                      <span className="flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-medium text-success"><ShieldCheck className="size-3" /> Issued</span>
                    )}
                    <Link to={`/verify/${c.verifyCode}`} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline">Verify link</Link>
                    {!c.revokedAt && canManageTemplates && <Button variant="ghost" size="icon-sm" aria-label={`Revoke ${c.recipientName}'s certificate`} onClick={() => setToRevoke(c.id)}><Ban /></Button>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <NewTemplateDialog open={creating} onOpenChange={setCreating} onCreated={() => { /* stays on this page; organizer opens the template card to edit fields */ }} />
      {(templates.data?.length ?? 0) > 0 && <IssueDialog open={issuing} onOpenChange={setIssuing} templates={templates.data!} />}
      <ConfirmDialog
        open={toDelete !== null} onOpenChange={(o) => !o && setToDelete(null)}
        title={`Delete ${toDelete?.name ?? 'template'}?`} confirmLabel="Delete template" pending={deleteTemplate.isPending}
        description="This also deletes every certificate issued from this template."
        onConfirm={() => toDelete && deleteTemplate.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })}
      />
      <ConfirmDialog
        open={toRevoke !== null} onOpenChange={(o) => !o && setToRevoke(null)}
        title="Revoke this certificate?" confirmLabel="Revoke" pending={revoke.isPending}
        description="The recipient's verification link will show it as revoked."
        onConfirm={() => toRevoke && revoke.mutate(toRevoke, { onSuccess: () => setToRevoke(null) })}
      />
    </div>
  );
}
