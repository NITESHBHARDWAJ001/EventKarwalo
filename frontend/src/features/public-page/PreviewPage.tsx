import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { ErrorState, FullScreenLoader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { PublicEventView } from '@/features/public-event/PublicEventView';
import { useSession } from '@/stores/session.store';
import { usePreview } from './public-page.api';

/** Exactly what the public sees, even for a draft event. Lives outside the admin shell so it's full width. */
export function PreviewPage() {
  const { orgSlug, eventId = '' } = useParams();
  const org = useSession((s) => s.me?.organizations.find((o) => o.slug === orgSlug));
  const preview = usePreview(org?.id ?? '', eventId);

  if (!org) return <ErrorState message="Organization not found." />;
  if (preview.isPending) return <FullScreenLoader />;
  if (preview.isError) return <ErrorState message={preview.error.message} onRetry={() => void preview.refetch()} />;

  const published = ['PUBLISHED', 'LIVE', 'COMPLETED'].includes(preview.data.event.status);
  return (
    <>
      <PublicEventView data={preview.data} preview />
      <div className="fixed inset-x-0 bottom-0 z-50 flex flex-wrap items-center justify-between gap-3 border-t bg-foreground px-4 py-3 text-sm text-background shadow-lg">
        <span><strong>Preview.</strong> {published ? 'This is what visitors see right now.' : 'Only you can see this. Publish the event to make it public.'}</span>
        <Button size="sm" variant="secondary" render={<Link to={`/o/${orgSlug}/events/${eventId}/public-page`} />} nativeButton={false}><ArrowLeft /> Back to editor</Button>
      </div>
    </>
  );
}
