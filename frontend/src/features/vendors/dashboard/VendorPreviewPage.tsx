import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorState } from '@/components/states';
import { Skeleton } from '@/components/ui/skeleton';
import { useOwnPreview } from '../extras.api';
import { VendorProfileView } from '../VendorProfilePage';
import { useVendor } from './VendorLayout';
import { StatusChip } from './vendor-dashboard-ui';

/** The vendor's own page exactly as visitors see it, available even while it is waiting for approval. */
export function VendorPreviewPage() {
  const own = useVendor();
  const { data, isPending, isError, refetch } = useOwnPreview();
  const [pin, setPin] = useState('');
  return (
    <div className="-mx-4 -mt-8 sm:-mx-8 lg:-mt-10">
      <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b bg-warning/10 px-4 py-2 text-sm backdrop-blur sm:px-8">
        <span className="flex items-center gap-2"><strong>Preview</strong><StatusChip status={own.status} />{own.status !== 'ACTIVE' && <span className="text-muted-foreground">Only you can see this until it is live.</span>}</span>
        <span className="flex gap-4"><Link to="/vendor/profile" className="font-medium text-primary hover:underline">Edit profile</Link><Link to="/vendor/photos" className="font-medium text-primary hover:underline">Photos</Link></span>
      </div>
      {isPending && <div className="p-8"><Skeleton className="h-56 rounded-xl" /></div>}
      {isError && <ErrorState message="We couldn't load your preview." onRetry={() => void refetch()} />}
      {data && <VendorProfileView v={data} pin={pin} onPin={setPin} preview />}
    </div>
  );
}
