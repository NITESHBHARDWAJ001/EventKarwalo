import { Link, useParams } from 'react-router-dom';
import { ExternalLink, Eye, PencilRuler } from 'lucide-react';
import { ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { PERMISSIONS } from '@/config/permissions';
import { BLOCK_META } from '@/features/public-event/blocks/block-meta';
import { useOrg } from '@/hooks/useOrg';
import { usePageSnapshot } from './public-page.api';

/**
 * The event's "Public page" tab. Editing happens in the full-screen page builder, because laying out a page needs room
 * for the outline, a live preview and the settings side by side.
 */
export function PublicPageEditor() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const snap = usePageSnapshot(org.id, eventId);
  if (!can(PERMISSIONS.EVENT_UPDATE, eventId)) return <PermissionDenied />;
  if (snap.isPending) return <ListSkeleton rows={3} />;
  if (snap.isError) return <ErrorState message={snap.error.message} onRetry={() => void snap.refetch()} />;

  const data = snap.data;
  const base = `/o/${org.slug}/events/${eventId}`;
  const isPublished = ['PUBLISHED', 'LIVE', 'COMPLETED'].includes(data.status);
  const shown = data.blocks.filter((b) => !b.hidden);

  return (
    <div className="max-w-3xl space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5 shadow-sm">
        <div className="min-w-0">
          <p className="text-sm font-medium">{isPublished ? 'Your public page is live' : 'Your public page is not published yet'}</p>
          <p className="mt-0.5 truncate font-mono text-sm text-muted-foreground">/e/{data.slug}</p>
          {!isPublished && <p className="mt-1 text-xs text-muted-foreground">Publish the event from <Link to={`${base}/settings`} className="text-primary hover:underline">Settings</Link> to make it visible. Until then only you can preview it.</p>}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" render={<Link to={`${base}/preview`} />} nativeButton={false}><Eye /> Preview</Button>
          {isPublished && <Button variant="outline" render={<a href={`/e/${data.slug}`} target="_blank" rel="noopener noreferrer" />} nativeButton={false}>View live <ExternalLink /></Button>}
        </div>
      </section>

      <section className="rounded-xl border bg-card p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-md">
            <h2 className="text-lg font-semibold">Design your page</h2>
            <p className="mt-1 text-sm text-muted-foreground">Arrange sections by dragging, pick a design for each one, add your own text, photos, video, a countdown or key numbers, and choose colours and fonts. You see every change on the real page as you make it.</p>
          </div>
          <Button size="lg" render={<Link to={`${base}/builder`} />} nativeButton={false}><PencilRuler /> Open the page builder</Button>
        </div>
        <div className="mt-6">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">On your page now · {shown.length} block{shown.length === 1 ? '' : 's'}</p>
          <ol className="mt-2 flex flex-wrap gap-1.5">
            {shown.map((b) => <li key={b.id} className="rounded-full border bg-muted/50 px-3 py-1 text-xs">{b.title?.trim() || BLOCK_META[b.type].label}</li>)}
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">Sections with nothing to show yet, like a schedule with no sessions, stay hidden from visitors automatically.</p>
        </div>
      </section>
    </div>
  );
}
