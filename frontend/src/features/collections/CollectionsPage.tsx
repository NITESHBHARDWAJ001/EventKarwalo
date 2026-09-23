import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Database, Plus } from 'lucide-react';
import { ApiError } from '@/api/client';
import { EmptyState, ErrorState, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { COLLECTION_TEMPLATES } from './collection-templates';
import { useCollections, useCreateCollection } from './collections.api';

function NewCollectionDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { eventId = '' } = useParams();
  const { org } = useOrg();
  const navigate = useNavigate();
  const create = useCreateCollection(org.id, eventId);
  const [templateId, setTemplateId] = useState(COLLECTION_TEMPLATES[0]!.id);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const template = COLLECTION_TEMPLATES.find((t) => t.id === templateId)!;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = (name.trim() || (template.id === 'custom' ? '' : template.name));
    if (finalName.length < 2) return setError('Give the collection a name.');
    create.mutate({ name: finalName, description: template.id === 'custom' ? null : template.description, fields: template.fields }, {
      onSuccess: (c) => { onOpenChange(false); navigate(c.id); },
      onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not create the collection.'),
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setName(''); setError(null); } }}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="space-y-5" noValidate>
          <DialogHeader>
            <DialogTitle>New collection</DialogTitle>
            <DialogDescription>A table for one kind of people or things. You can change its fields any time.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Template">
            {COLLECTION_TEMPLATES.map((t) => (
              <label key={t.id} className={cn('cursor-pointer rounded-lg border p-3 text-sm transition-colors', templateId === t.id ? 'border-primary bg-primary/5' : 'hover:bg-muted')}>
                <input type="radio" name="ct" className="sr-only" checked={templateId === t.id} onChange={() => setTemplateId(t.id)} />
                <span className="block font-medium">{t.name}</span>
                <span className="block text-xs text-muted-foreground">{t.description}</span>
              </label>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nc-name">Name {template.id !== 'custom' && <span className="text-muted-foreground">(optional)</span>}</Label>
            <Input id="nc-name" value={name} placeholder={template.id === 'custom' ? 'e.g. Equipment' : template.name} onChange={(e) => setName(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CollectionsPage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const allowed = can(PERMISSIONS.COLLECTION_VIEW, eventId);
  const { data, isPending, isError, error, refetch } = useCollections(org.id, eventId, allowed);
  const [creating, setCreating] = useState(false);

  if (!allowed) return <PermissionDenied />;
  const canCreate = can(PERMISSIONS.COLLECTION_CREATE, eventId);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Data</h2>
          <p className="mt-1 text-sm text-muted-foreground">Participants, volunteers, sponsors and anything else you keep track of.</p>
        </div>
        {canCreate && data && data.length > 0 && <Button onClick={() => setCreating(true)}><Plus /> New collection</Button>}
      </div>

      <div className="mt-6">
        {isPending && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-xl" />)}</div>}
        {isError && <ErrorState message={error.message} onRetry={() => void refetch()} />}
        {data?.length === 0 && (
          <div className="rounded-xl border bg-card shadow-sm">
            <EmptyState title="No data collections yet" action={canCreate ? <Button onClick={() => setCreating(true)}><Plus /> Create one</Button> : undefined}>
              Keep a live list of participants, volunteers or sponsors — with search, filters and export.
            </EmptyState>
          </div>
        )}
        {data && data.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.map((c) => (
              <Link key={c.id} to={c.id} className="group rounded-xl border bg-card p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary"><Database className="size-5" /></span>
                  <div className="min-w-0">
                    <p className="truncate font-heading text-lg font-semibold">{c.name}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">{c._count.records.toLocaleString('en-IN')} {c._count.records === 1 ? 'record' : 'records'}</p>
                  </div>
                </div>
                {c.description && <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{c.description}</p>}
              </Link>
            ))}
          </div>
        )}
      </div>
      <NewCollectionDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
