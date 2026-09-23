import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CornerDownRight, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import type { SubEvent } from '@/api/types';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { formatDateTime } from '@/utils/format';
import { useDeleteSubEvent, useSubEvents } from './events.api';
import { KIND_LABEL } from './events.constants';
import { SubEventDialog } from './SubEventDialog';

interface Node extends SubEvent { children: Node[] }

function buildTree(items: SubEvent[]): Node[] {
  const byId = new Map<string, Node>(items.map((i) => [i.id, { ...i, children: [] }]));
  const roots: Node[] = [];
  for (const n of byId.values()) {
    const parent = n.parentId ? byId.get(n.parentId) : undefined;
    (parent ? parent.children : roots).push(n);
  }
  return roots;
}

type DialogState = { item?: SubEvent; parent?: SubEvent } | null;

export function EventStructurePage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const canEdit = can(PERMISSIONS.EVENT_UPDATE, eventId);
  const { data, isPending, isError, error, refetch } = useSubEvents(org.id, eventId);
  const remove = useDeleteSubEvent(org.id, eventId);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [toDelete, setToDelete] = useState<SubEvent | null>(null);
  const tree = useMemo(() => buildTree(data ?? []), [data]);

  if (isPending) return <ListSkeleton />;
  if (isError) return <ErrorState message={error.message} onRetry={() => void refetch()} />;

  const row = (n: Node, depth: number) => {
    const when = formatDateTime(n.startsAt);
    return (
      <li key={n.id}>
        <div className="group flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-3 hover:bg-muted/60" style={{ marginLeft: depth * 28 }}>
          {depth > 0 && <CornerDownRight className="size-4 shrink-0 text-muted-foreground" />}
          <div className="min-w-0 flex-1 basis-48">
            <p className="font-medium">{n.name}</p>
            <p className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
              {when && <span>{when}</span>}
              {n.location && <span className="inline-flex items-center gap-1"><MapPin className="size-3" />{n.location}</span>}
            </p>
          </div>
          <Badge variant="secondary">{KIND_LABEL[n.kind]}</Badge>
          {canEdit && (
            <div className="flex gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
              <Button variant="ghost" size="icon-sm" aria-label={`Add inside ${n.name}`} onClick={() => setDialog({ parent: n })}><Plus /></Button>
              <Button variant="ghost" size="icon-sm" aria-label={`Edit ${n.name}`} onClick={() => setDialog({ item: n })}><Pencil /></Button>
              <Button variant="ghost" size="icon-sm" aria-label={`Delete ${n.name}`} onClick={() => setToDelete(n)}><Trash2 /></Button>
            </div>
          )}
        </div>
        {n.children.length > 0 && <ul>{n.children.map((c) => row(c, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Structure</h2>
          <p className="mt-1 text-sm text-muted-foreground">Sub-events, sessions, activities and rounds that make up this event.</p>
        </div>
        {canEdit && tree.length > 0 && <Button onClick={() => setDialog({})}><Plus /> Add</Button>}
      </div>

      <div className="mt-6 rounded-xl border bg-card p-2 shadow-sm">
        {tree.length === 0 ? (
          <EmptyState
            title="Nothing here yet"
            action={canEdit ? <Button onClick={() => setDialog({})}><Plus /> Add the first item</Button> : undefined}
          >
            Split your event into sub-events like a hackathon, a contest or a keynote session.
          </EmptyState>
        ) : (
          <ul>{tree.map((n) => row(n, 0))}</ul>
        )}
      </div>

      <SubEventDialog
        orgId={org.id}
        eventId={eventId}
        open={dialog !== null}
        onOpenChange={(o) => !o && setDialog(null)}
        item={dialog?.item}
        parent={dialog?.parent}
      />
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`Delete ${toDelete?.name ?? ''}?`}
        description="Anything nested inside it will be deleted too. This can't be undone."
        confirmLabel="Delete"
        pending={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })}
      />
    </div>
  );
}
