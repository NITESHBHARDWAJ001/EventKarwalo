import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Eye, Megaphone, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState, ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useSubEvents } from '@/features/events/events.api';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/format';
import { AnnouncementDialog } from './AnnouncementDialog';
import { AUDIENCES, stateOf, useAnnouncementActions, useAnnouncements, type Announcement, type AnnouncementState } from './announcements.api';

const STATE_META: Record<AnnouncementState, { label: string; tone: string }> = {
  draft: { label: 'Draft', tone: 'bg-muted text-muted-foreground' },
  scheduled: { label: 'Scheduled', tone: 'bg-info/15 text-info' },
  live: { label: 'Live', tone: 'bg-success/15 text-success' },
  expired: { label: 'Expired', tone: 'bg-muted text-muted-foreground' },
};
const PRIORITY_BAR = { NORMAL: 'bg-border', IMPORTANT: 'bg-warning', URGENT: 'bg-destructive' } as const;
const FILTERS: { value: AnnouncementState | 'all'; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'live', label: 'Live' }, { value: 'draft', label: 'Drafts' }, { value: 'scheduled', label: 'Scheduled' }, { value: 'expired', label: 'Expired' },
];

export function AnnouncementsPage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const allowed = can(PERMISSIONS.EVENT_VIEW, eventId);
  const list = useAnnouncements(org.id, eventId, allowed);
  const subEvents = useSubEvents(org.id, eventId);
  const actions = useAnnouncementActions(org.id, eventId);
  const [filter, setFilter] = useState<AnnouncementState | 'all'>('all');
  const [open, setOpen] = useState<Announcement | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<Announcement | null>(null);

  if (!allowed) return <PermissionDenied />;
  if (list.isPending) return <ListSkeleton />;
  if (list.isError) return <ErrorState message={list.error.message} onRetry={() => void list.refetch()} />;

  const staff = list.data.canManage;
  const canCreate = can(PERMISSIONS.ANNOUNCEMENT_CREATE, eventId);
  const canEdit = can(PERMISSIONS.ANNOUNCEMENT_UPDATE, eventId);
  const canPublish = can(PERMISSIONS.ANNOUNCEMENT_PUBLISH, eventId);
  const now = new Date();
  const items = list.data.announcements.filter((a) => filter === 'all' || stateOf(a, now) === filter);
  const audienceLabel = (a: Announcement) =>
    a.audience === 'SUB_EVENT' ? `Members of ${subEvents.data?.find((s) => s.id === a.subEventId)?.name ?? 'a sub-event'}` : AUDIENCES.find((x) => x.value === a.audience)!.label;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Announcements</h2>
          <p className="mt-1 text-sm text-muted-foreground">{staff ? 'Updates for everyone involved in the event.' : 'Updates for you from the organizers.'}</p>
        </div>
        {canCreate && <Button onClick={() => setOpen('new')}><Plus /> New announcement</Button>}
      </div>

      {staff && (
        <div className="mt-5 flex flex-wrap gap-1.5" role="group" aria-label="Filter">
          {FILTERS.map((f) => (
            <button key={f.value} aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}
              className={cn('rounded-full border px-3 py-1 text-sm transition-colors', filter === f.value ? 'border-primary bg-primary/10 font-medium text-primary' : 'hover:bg-muted')}>{f.label}</button>
          ))}
        </div>
      )}

      <div className="mt-5">
        {items.length === 0 ? (
          <div className="rounded-xl border bg-card shadow-sm">
            <EmptyState title={filter !== 'all' ? 'Nothing here' : staff ? 'No announcements yet' : "You're all caught up"}
              action={filter === 'all' && canCreate ? <Button onClick={() => setOpen('new')}><Plus /> Write the first one</Button> : undefined}>
              {filter !== 'all' ? 'No announcements match this filter.' : staff ? 'Post an update and choose exactly who receives it.' : 'New announcements for you will appear here.'}
            </EmptyState>
          </div>
        ) : (
          <ul className="space-y-3">
            {items.map((a) => {
              const st = stateOf(a, now);
              const m = STATE_META[st];
              return (
                <li key={a.id} className={cn('flex overflow-hidden rounded-xl border bg-card shadow-sm', st === 'expired' && 'opacity-70')}>
                  <span className={cn('w-1.5 shrink-0', PRIORITY_BAR[a.priority])} aria-hidden />
                  <div className="min-w-0 flex-1 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                      <h3 className="font-sans text-base font-semibold">
                        {a.priority !== 'NORMAL' && <span className={cn('mr-2 text-xs font-medium tracking-wide uppercase', a.priority === 'URGENT' ? 'text-destructive' : 'text-warning')}>{a.priority.toLowerCase()}</span>}
                        {a.title}
                      </h3>
                      {staff && <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', m.tone)}>{m.label}</span>}
                    </div>
                    <p className="mt-1.5 text-sm whitespace-pre-line text-muted-foreground">{a.content}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      {staff && <span className="inline-flex items-center gap-1"><Users className="size-3.5" />{audienceLabel(a)}</span>}
                      {staff && a.isPublic && <span className="inline-flex items-center gap-1"><Eye className="size-3.5" />Public page</span>}
                      {a.publishedAt && <span>{st === 'scheduled' ? 'Goes live' : 'Published'} {formatDateTime(a.publishedAt)}</span>}
                      {a.expiresAt && <span>{st === 'expired' ? 'Expired' : 'Expires'} {formatDateTime(a.expiresAt)}</span>}
                    </div>
                    {(canEdit || canPublish) && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {canPublish && (st === 'draft' || st === 'expired'
                          ? <Button size="sm" disabled={actions.publish.isPending} onClick={() => actions.publish.mutate({ id: a.id })}><Megaphone /> {st === 'expired' ? 'Republish' : 'Publish'}</Button>
                          : <Button size="sm" variant="outline" disabled={actions.unpublish.isPending} onClick={() => actions.unpublish.mutate(a.id)}>Unpublish</Button>)}
                        {canEdit && <Button size="sm" variant="ghost" onClick={() => setOpen(a)}><Pencil /> Edit</Button>}
                        {canEdit && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setToDelete(a)}><Trash2 /> Delete</Button>}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <AnnouncementDialog eventId={eventId} item={open} onOpenChange={(o) => !o && setOpen(null)} />
      <ConfirmDialog
        open={toDelete !== null} onOpenChange={(o) => !o && setToDelete(null)} title={`Delete "${toDelete?.title ?? ''}"?`}
        description="It will disappear for everyone. This can't be undone." confirmLabel="Delete" pending={actions.remove.isPending}
        onConfirm={() => toDelete && actions.remove.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })}
      />
    </div>
  );
}
