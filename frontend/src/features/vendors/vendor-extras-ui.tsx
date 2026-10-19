import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Flag, Heart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session.store';
import { apiMessage, rupees } from './vendor-ui';
import { REPORT_REASONS, usePublicAvailability, useReport, useRequestPackage, useSavedSlugs, useToggleSaved, type ReportTargetType } from './extras.api';
import { PRICE_UNIT_LABEL, type VendorPackage } from './vendors.api';

// ------------------------------------------------------------------ save (heart)

/** Signed-out visitors are sent to sign in and come straight back; the heart then works. */
export function SaveHeart({ slug, className, label = true }: { slug: string; className?: string; label?: boolean }) {
  const status = useSession((s) => s.status);
  const ownSlug = useSession((s) => s.me?.vendor?.slug);
  const slugs = useSavedSlugs().data ?? [];
  const toggle = useToggleSaved();
  const navigate = useNavigate();
  const here = useLocation();
  if (ownSlug === slug) return null;
  const saved = slugs.includes(slug);
  const click = (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    if (status !== 'authed') return navigate('/login', { state: { from: here.pathname + here.search } });
    toggle.mutate({ slug, saved: !saved });
  };
  return (
    <button type="button" onClick={click} aria-pressed={saved} aria-label={saved ? 'Remove from saved vendors' : 'Save this vendor'} disabled={toggle.isPending}
      className={cn('inline-flex items-center gap-1.5 rounded-full border bg-background/95 px-2.5 py-1.5 text-sm shadow-sm transition-colors hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50', className)}>
      <Heart className={cn('size-4', saved && 'fill-destructive text-destructive')} />{label && <span>{saved ? 'Saved' : 'Save'}</span>}
    </button>
  );
}

// ------------------------------------------------------------------ report

export function ReportDialog({ targetType, target, title, onClose }: { targetType: ReportTargetType; target: string; title: string; onClose: () => void }) {
  const report = useReport();
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setError(null);
    report.mutate({ targetType, target, reason, details: details.trim() || null }, { onSuccess: () => setDone(true), onError: (er) => setError(apiMessage(er, 'Could not send your report.')) });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {done ? (
          <div className="space-y-4">
            <DialogHeader><DialogTitle>Thank you</DialogTitle><DialogDescription>Our team will look at this. You will get a note when it is reviewed. The other person is not told who reported.</DialogDescription></DialogHeader>
            <div className="flex justify-end"><Button onClick={onClose}>Close</Button></div>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={submit}>
            <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>Tell us what is wrong. Only the Event Karwalo team sees this.</DialogDescription></DialogHeader>
            <fieldset className="space-y-2">
              <legend className="sr-only">Reason</legend>
              {REPORT_REASONS.map((r) => (
                <label key={r.id} className={cn('flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm', reason === r.id && 'border-primary bg-primary/5')}>
                  <input type="radio" name="reason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} className="accent-[var(--primary)]" />{r.label}
                </label>
              ))}
            </fieldset>
            <div className="space-y-1.5"><Label htmlFor="rp-details">More detail (optional)</Label><Textarea id="rp-details" rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} /></div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={!reason || report.isPending}>{report.isPending ? 'Sending…' : 'Send report'}</Button></div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ReportButton({ targetType, target, title, label = 'Report', className }: { targetType: ReportTargetType; target: string; title: string; label?: string; className?: string }) {
  const status = useSession((s) => s.status);
  const navigate = useNavigate();
  const here = useLocation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => (status === 'authed' ? setOpen(true) : navigate('/login', { state: { from: here.pathname + here.search } }))}
        className={cn('inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline', className)}><Flag className="size-3.5" />{label}</button>
      {open && <ReportDialog targetType={targetType} target={target} title={title} onClose={() => setOpen(false)} />}
    </>
  );
}

// ------------------------------------------------------------------ public availability

const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const pad = (n: number) => String(n).padStart(2, '0');

/** A read-only month: which days the vendor cannot take work. The reason is never shown to the public. */
export function AvailabilityMonth({ slug }: { slug: string }) {
  const todayIst = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  const [c, setC] = useState({ y: Number(todayIst.slice(0, 4)), m: Number(todayIst.slice(5, 7)) - 1 });
  const month = `${c.y}-${pad(c.m + 1)}`;
  const { data, isPending } = usePublicAvailability(slug, month);
  const taken = new Set(data?.unavailable ?? []);
  const lead = (new Date(c.y, c.m, 1).getDay() + 6) % 7;
  const count = new Date(c.y, c.m + 1, 0).getDate();
  const title = new Date(c.y, c.m, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const move = (by: number) => setC((p) => { const d = new Date(p.y, p.m + by, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const atStart = month <= todayIst.slice(0, 7);
  return (
    <div className="max-w-sm">
      <div className="mb-2 flex items-center justify-between">
        <Button variant="ghost" size="icon-sm" onClick={() => move(-1)} disabled={atStart} aria-label="Previous month"><ChevronLeft /></Button>
        <span className="text-sm font-medium" aria-live="polite">{title}</span>
        <Button variant="ghost" size="icon-sm" onClick={() => move(1)} aria-label="Next month"><ChevronRight /></Button>
      </div>
      <div className={cn('grid grid-cols-7 gap-1 text-center text-xs', isPending && 'opacity-50')} role="grid" aria-label={`Availability, ${title}`}>
        {WEEK.map((w, i) => <div key={i} className="py-1 text-muted-foreground">{w}</div>)}
        {Array.from({ length: lead }, (_, i) => <div key={`e${i}`} />)}
        {Array.from({ length: count }, (_, i) => {
          const d = i + 1, k = `${month}-${pad(d)}`, past = k < todayIst, busy = taken.has(k);
          return <div key={k} role="gridcell" aria-label={`${d} ${title}${busy ? ', not available' : past ? '' : ', available'}`}
            className={cn('grid aspect-square place-items-center rounded-md', past ? 'text-muted-foreground/40' : busy ? 'bg-destructive/10 text-destructive line-through' : 'bg-success/10 text-success')}>{d}</div>;
        })}
      </div>
      <p className="mt-2 flex gap-4 text-xs text-muted-foreground"><span className="flex items-center gap-1.5"><span className="size-2.5 rounded bg-success/30" />Free</span><span className="flex items-center gap-1.5"><span className="size-2.5 rounded bg-destructive/30" />Not available</span></p>
    </div>
  );
}

// ------------------------------------------------------------------ request a package

/** Starts a chat with the package and date already filled in, so the vendor can reply with an offer. */
export function PackageRequestDialog({ vendorSlug, vendorName, pkg, onClose }: { vendorSlug: string; vendorName: string; pkg: VendorPackage; onClose: () => void }) {
  const req = useRequestPackage();
  const navigate = useNavigate();
  const status = useSession((s) => s.status);
  const here = useLocation();
  const minDate = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const [date, setDate] = useState('');
  const [guests, setGuests] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setError(null);
    if (status !== 'authed') return navigate('/login', { state: { from: here.pathname + here.search } });
    req.mutate(
      { vendorSlug, packageId: pkg.id, eventDate: new Date(`${date}T12:00:00+05:30`).toISOString(), guests: guests ? Number(guests) : null, note: note.trim() || null },
      { onSuccess: (r) => navigate(`/messages/${r.id}`), onError: (er) => setError(apiMessage(er, 'Could not send your request.')) },
    );
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form className="space-y-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>Request “{pkg.name}”</DialogTitle>
            <DialogDescription>{rupees(pkg.price)} {PRICE_UNIT_LABEL[pkg.unit]} · {vendorName}. We open a chat with these details, and the vendor can reply with an offer you pay for on Event Karwalo.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="pk-date"><CalendarDays className="mr-1 inline size-3.5" />Event date</Label><Input id="pk-date" type="date" min={minDate} value={date} onChange={(e) => setDate(e.target.value)} required /></div>
          <div className="space-y-1.5"><Label htmlFor="pk-guests">Number of guests (optional)</Label><Input id="pk-guests" inputMode="numeric" value={guests} onChange={(e) => setGuests(e.target.value.replace(/\D/g, '').slice(0, 6))} /></div>
          <div className="space-y-1.5"><Label htmlFor="pk-note">Anything to add? (optional)</Label><Textarea id="pk-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Venue, timing, special needs" /></div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={!date || req.isPending}>{req.isPending ? 'Sending…' : status === 'authed' ? 'Send request' : 'Sign in to send'}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
