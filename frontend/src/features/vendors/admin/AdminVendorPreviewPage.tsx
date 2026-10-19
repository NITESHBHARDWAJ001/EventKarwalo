import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { ErrorState, PermissionDenied } from '@/components/states';
import { Skeleton } from '@/components/ui/skeleton';
import { PERMISSIONS } from '@/config/permissions';
import { useOrg } from '@/hooks/useOrg';
import { adminVendorPreview } from '../extras.api';
import { VendorProfileView } from '../VendorProfilePage';

/** A vendor's public page as visitors would see it, before (or without) it being live. For deciding on approval. */
export function AdminVendorPreviewPage() {
  const { id = '', orgSlug = '' } = useParams();
  const { can } = useOrg();
  const [pin, setPin] = useState('');
  const q = useQuery({ queryKey: ['marketplace-admin', 'vendor-preview', id], queryFn: () => adminVendorPreview(id), enabled: can(PERMISSIONS.PLATFORM_MANAGE), retry: false });
  if (!can(PERMISSIONS.PLATFORM_MANAGE)) return <PermissionDenied />;
  return (
    <div className="-mx-4 -mt-4 sm:-mx-8">
      <div className="sticky top-0 z-20 flex items-center gap-3 border-b bg-warning/10 px-4 py-2 text-sm backdrop-blur sm:px-8">
        <Link to={`/o/${orgSlug}/marketplace?tab=vendors`} className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"><ArrowLeft className="size-4" />Back to vendors</Link>
        <span className="text-muted-foreground">Admin preview. Visitors only see this once the vendor is live.</span>
      </div>
      {q.isPending && <div className="p-8"><Skeleton className="h-56 rounded-xl" /></div>}
      {q.isError && <ErrorState message="We couldn't load this vendor." onRetry={() => void q.refetch()} />}
      {q.data && <VendorProfileView v={q.data} pin={pin} onPin={setPin} preview />}
    </div>
  );
}
