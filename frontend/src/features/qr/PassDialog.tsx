import { useState } from 'react';
import { Check, Copy, Printer, RefreshCw, ShieldOff } from 'lucide-react';
import { ApiError } from '@/api/client';
import { QrImage, qrDataUrl } from '@/components/QrImage';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { usePassToken, useRegeneratePass, useRevokePass } from './qr.api';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A printable badge in its own window, so the app's chrome never ends up on the paper. */
async function printBadge(name: string, eventName: string, token: string) {
  const img = await qrDataUrl(token);
  const w = window.open('', '_blank', 'width=420,height=560');
  if (!w) return;
  w.document.write(`<!doctype html><title>${esc(name)}</title>
    <style>body{font-family:system-ui,sans-serif;text-align:center;margin:0;padding:32px}h1{font-size:26px;margin:0 0 4px}p{margin:0;color:#555}
    img{width:300px;height:300px;margin:24px 0 8px}small{color:#777}</style>
    <h1>${esc(name)}</h1><p>${esc(eventName)}</p><img src="${img}" alt="QR pass"/><br><small>Show this code at the entrance</small>
    <script>window.onload=()=>{setTimeout(()=>window.print(),150)}<\/script>`);
  w.document.close();
}

interface Props { passId: string | null; eventName: string; onOpenChange: (open: boolean) => void; eventId: string }

export function PassDialog({ passId, eventName, eventId, onOpenChange }: Props) {
  const { org, can } = useOrg();
  const [currentId, setCurrentId] = useState<string | null>(null);
  const activeId = currentId ?? passId;
  const pass = usePassToken(org.id, eventId, activeId);
  const revoke = useRevokePass(org.id, eventId);
  const regenerate = useRegeneratePass(org.id, eventId);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canRevoke = can(PERMISSIONS.QR_REVOKE, eventId);
  const revoked = pass.data?.status === 'REVOKED';

  const close = (o: boolean) => { if (!o) { setCurrentId(null); setError(null); } onOpenChange(o); };
  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : 'Something went wrong.');

  return (
    <Dialog open={passId !== null} onOpenChange={close}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{pass.data?.label ?? 'QR pass'}</DialogTitle>
          <DialogDescription>{eventName}</DialogDescription>
        </DialogHeader>

        {pass.isPending && <div className="mx-auto size-[220px] animate-pulse rounded-lg bg-muted" />}
        {pass.isError && <p role="alert" className="text-sm text-destructive">Couldn't load the pass.</p>}
        {pass.data && (
          <div className="flex flex-col items-center gap-3">
            <div className={revoked ? 'opacity-30' : undefined}><QrImage value={pass.data.token} label={`QR pass for ${pass.data.label}`} /></div>
            {revoked
              ? <p className="rounded-md bg-destructive/10 px-3 py-1.5 text-sm font-medium text-destructive">This pass has been revoked</p>
              : <p className="text-xs text-muted-foreground">Scan at the entrance or at a session.</p>}
          </div>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        {pass.data && !revoked && (
          <div className="flex flex-wrap justify-center gap-2 border-t pt-4">
            <Button variant="outline" size="sm" onClick={() => void printBadge(pass.data.label, eventName, pass.data.token)}><Printer /> Print</Button>
            <Button variant="outline" size="sm" onClick={() => { void navigator.clipboard?.writeText(pass.data.token); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
              {copied ? <><Check /> Copied</> : <><Copy /> Copy code</>}
            </Button>
            {canRevoke && (
              <>
                <Button variant="ghost" size="sm" disabled={regenerate.isPending} onClick={() => regenerate.mutate(pass.data.id, { onSuccess: (p) => setCurrentId(p.id), onError: fail })}><RefreshCw /> New code</Button>
                <Button variant="ghost" size="sm" className="text-destructive" disabled={revoke.isPending} onClick={() => revoke.mutate(pass.data.id, { onError: fail, onSuccess: () => void pass.refetch() })}><ShieldOff /> Revoke</Button>
              </>
            )}
          </div>
        )}
        {pass.data && !revoked && canRevoke && <p className="text-center text-xs text-muted-foreground">Lost or shared a pass? "New code" cancels the old one immediately.</p>}
      </DialogContent>
    </Dialog>
  );
}
