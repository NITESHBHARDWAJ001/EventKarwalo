import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Copy, FileText, Plus, Trash2 } from 'lucide-react';
import { ApiError } from '@/api/client';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState, ErrorState, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { ALL_FORM_TEMPLATES, type FormTemplateEntry } from './builder/form-templates';
import { useCreateForm, useDeleteForm, useForms, type FormSummary } from './forms.api';
import { api } from '@/api/client';
import { useQueryClient } from '@tanstack/react-query';

const PURPOSE_LABEL = { GENERAL: 'General', REGISTRATION: 'Registration', FEEDBACK: 'Feedback' } as const;

function NewFormDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { eventId = '' } = useParams();
  const { org } = useOrg();
  const navigate = useNavigate();
  const create = useCreateForm(org.id, eventId);
  const [name, setName] = useState('');
  const [template, setTemplate] = useState(ALL_FORM_TEMPLATES[0]!.id);
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = ALL_FORM_TEMPLATES.find((x) => x.id === template)!;
    if (name.trim().length < 2) return setError('Give the form a name.');
    create.mutate(
      { name: name.trim(), purpose: t.purpose, definition: t.build() },
      {
        onSuccess: (f) => { onOpenChange(false); navigate(`${f.id}/builder`); },
        onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not create the form.'),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setName(''); setError(null); } }}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="space-y-5" noValidate>
          <DialogHeader>
            <DialogTitle>New form</DialogTitle>
            <DialogDescription>Start from a template or a blank canvas — you can change everything.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="nf-name">Form name</Label>
            <Input id="nf-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Participant registration" />
          </div>
          <div className="max-h-[45vh] space-y-4 overflow-y-auto pr-1" role="radiogroup" aria-label="Template">
            {([...new Set(ALL_FORM_TEMPLATES.map((t) => t.group))] as FormTemplateEntry['group'][]).map((g) => (
              <div key={g} className="space-y-2">
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g}</p>
                {ALL_FORM_TEMPLATES.filter((t) => t.group === g).map((t) => (
                  <label key={t.id} className={cn('flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors', template === t.id ? 'border-primary bg-primary/5' : 'hover:bg-muted')}>
                    <input type="radio" name="tpl" className="mt-1 accent-[var(--ek-primary)]" checked={template === t.id} onChange={() => setTemplate(t.id)} />
                    <span><span className="block text-sm font-medium">{t.name}</span><span className="block text-xs text-muted-foreground">{t.description}</span></span>
                  </label>
                ))}
              </div>
            ))}
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create & open builder'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function FormsPage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const qc = useQueryClient();
  const { data, isPending, isError, error, refetch } = useForms(org.id, eventId, can(PERMISSIONS.FORM_VIEW, eventId));
  const del = useDeleteForm(org.id, eventId);
  const [creating, setCreating] = useState(false);
  const [toDelete, setToDelete] = useState<FormSummary | null>(null);

  if (!can(PERMISSIONS.FORM_VIEW, eventId)) return <PermissionDenied />;
  const canCreate = can(PERMISSIONS.FORM_CREATE, eventId);
  const canEdit = can(PERMISSIONS.FORM_UPDATE, eventId);

  const duplicate = async (id: string) => {
    await api(`/organizations/${org.id}/events/${eventId}/forms/${id}/duplicate`, { method: 'POST' });
    await qc.invalidateQueries({ queryKey: ['forms', org.id, eventId] });
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Forms</h2>
          <p className="mt-1 text-sm text-muted-foreground">Registration, feedback and any other data you want to collect.</p>
        </div>
        {canCreate && data && data.length > 0 && <Button onClick={() => setCreating(true)}><Plus /> New form</Button>}
      </div>

      <div className="mt-6">
        {isPending && <div className="space-y-3">{[0, 1].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>}
        {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
        {data?.length === 0 && (
          <div className="rounded-xl border bg-card shadow-sm">
            <EmptyState title="No forms yet" action={canCreate ? <Button onClick={() => setCreating(true)}><Plus /> Create a form</Button> : undefined}>
              Build a registration form and share it on your event page.
            </EmptyState>
          </div>
        )}
        {data && data.length > 0 && (
          <ul className="space-y-3">
            {data.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card p-4 shadow-sm">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><FileText className="size-5" /></span>
                <div className="min-w-0 flex-1 basis-52">
                  <Link to={canEdit ? `${f.id}/builder` : `../responses?form=${f.id}`} className="font-medium hover:text-primary">{f.name}</Link>
                  <p className="text-xs text-muted-foreground">
                    {PURPOSE_LABEL[f.purpose]} · {f._count.submissions} {f._count.submissions === 1 ? 'response' : 'responses'}
                  </p>
                </div>
                {f.publicSettings?.enabled && <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary" title="Anyone with the link can respond">Shared</span>}
                <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', f.status === 'PUBLISHED' ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground')}>
                  {f.status === 'PUBLISHED' ? `Live · v${f.version}` : 'Draft'}
                </span>
                <div className="flex gap-0.5">
                  {canCreate && <Button variant="ghost" size="icon-sm" aria-label={`Duplicate ${f.name}`} onClick={() => void duplicate(f.id)}><Copy /></Button>}
                  {can(PERMISSIONS.FORM_DELETE, eventId) && <Button variant="ghost" size="icon-sm" aria-label={`Delete ${f.name}`} onClick={() => setToDelete(f)}><Trash2 /></Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <NewFormDialog open={creating} onOpenChange={setCreating} />
      <ConfirmDialog
        open={toDelete !== null} onOpenChange={(o) => !o && setToDelete(null)}
        title={`Delete ${toDelete?.name ?? 'form'}?`} confirmLabel="Delete form" pending={del.isPending}
        description="The form and all of its responses will be permanently deleted."
        onConfirm={() => toDelete && del.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })}
      />
    </div>
  );
}
