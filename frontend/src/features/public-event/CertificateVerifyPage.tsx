import { useParams } from 'react-router-dom';
import { Check, ShieldAlert, ShieldCheck } from 'lucide-react';
import { BrandWordmark } from '@/components/Brand';
import { FullScreenLoader } from '@/components/states';
import { formatDateTime } from '@/utils/format';
import { useVerifyCertificate } from './public.api';

/** A neutral, event-agnostic page: anyone with a certificate code (or its QR) can confirm it's genuine. */
export function CertificateVerifyPage() {
  const { code = '' } = useParams();
  const { data, isPending } = useVerifyCertificate(code);

  if (isPending) return <FullScreenLoader />;
  const valid = data?.valid === true;

  return (
    <div className="min-h-screen bg-background px-5 py-12 text-foreground">
      <div className="mx-auto max-w-lg">
        <BrandWordmark className="mx-auto mb-8 justify-center" />
        <div className="rounded-2xl border bg-card p-8 text-center shadow-sm" role="status">
          {valid ? (
            <>
              <span className="mx-auto grid size-14 place-items-center rounded-full bg-success/15 text-success"><ShieldCheck className="size-7" /></span>
              <h1 className="mt-4 text-2xl font-semibold">This certificate is genuine</h1>
              {data.imageUrl && <img src={data.imageUrl} alt="Certificate" className="mx-auto mt-6 max-w-full rounded-lg border" />}
              <dl className="mt-6 space-y-2.5 border-t pt-6 text-left text-sm">
                <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Issued to</dt><dd className="font-medium">{data.recipientName}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-muted-foreground">For</dt><dd className="text-right font-medium">{data.eventName}</dd></div>
                {data.templateName && <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Certificate</dt><dd className="text-right">{data.templateName}</dd></div>}
                {data.issuedAt && <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Issued</dt><dd className="text-right">{formatDateTime(data.issuedAt)}</dd></div>}
              </dl>
              <p className="mt-6 inline-flex items-center gap-1.5 text-xs text-success"><Check className="size-3.5" />Verified by Event Karwalo</p>
            </>
          ) : (
            <>
              <span className="mx-auto grid size-14 place-items-center rounded-full bg-destructive/10 text-destructive"><ShieldAlert className="size-7" /></span>
              <h1 className="mt-4 text-2xl font-semibold">We couldn't verify this certificate</h1>
              <p className="mt-2 text-muted-foreground">The code may be wrong, or the certificate may have been revoked.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
