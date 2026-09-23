import { useState } from 'react';
import { QrCode } from 'lucide-react';
import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { useEvent } from '@/features/events/events.api';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { PassDialog } from './PassDialog';
import { useEnsurePass, useSubjectPass, type PassSubject } from './qr.api';

/** "View / generate QR pass" for a registration or a data record. Renders nothing if QR is off or the user can't manage passes. */
export function PassPanel({ eventId, subjectType, subjectId, eligible, hint }: {
  eventId: string; subjectType: PassSubject; subjectId: string; eligible: boolean; hint?: string;
}) {
  const { org, can } = useOrg();
  const event = useEvent(org.id, eventId);
  const on = Boolean(event.data?.features.qr_enabled) && can(PERMISSIONS.QR_GENERATE, eventId);
  const pass = useSubjectPass(org.id, eventId, subjectType, subjectId, on);
  const ensure = useEnsurePass(org.id, eventId);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!on || pass.isPending) return null;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/40 px-4 py-3">
      <QrCode className="size-5 text-muted-foreground" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium">QR pass</p>
        <p className="text-xs text-muted-foreground">{pass.data ? 'Active. Show it at the entrance.' : eligible ? 'No pass yet.' : hint ?? 'Not available.'}</p>
      </div>
      {pass.data ? (
        <Button size="sm" variant="outline" onClick={() => setOpen(pass.data!.id)}>View pass</Button>
      ) : eligible ? (
        <Button size="sm" disabled={ensure.isPending} onClick={() => ensure.mutate({ subjectType, subjectId }, { onSuccess: (p) => setOpen(p.id), onError: (e) => setError(e instanceof ApiError ? e.message : 'Could not create the pass.') })}>Generate pass</Button>
      ) : null}
      {error && <p role="alert" className="w-full text-xs text-destructive">{error}</p>}
      <PassDialog passId={open} eventId={eventId} eventName={event.data?.event.name ?? 'Event'} onOpenChange={(o) => !o && setOpen(null)} />
    </div>
  );
}
