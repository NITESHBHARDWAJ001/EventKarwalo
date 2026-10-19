import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { apiMessage } from '../vendor-ui';
import { useMyCalendar, useSaveAvailability } from '../extras.api';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = (n: number) => String(n).padStart(2, '0');
const key = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
/** Today's calendar day in India, whatever the browser's time zone, because availability is kept by Indian days. */
const todayIst = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** Only the vendor can see why a day is blocked and which job sits on it. The public sees "not available" and nothing more. */
export function VendorAvailabilityPage() {
  const today = todayIst();
  const [cursor, setCursor] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }));
  const first = key(cursor.y, cursor.m, 1);
  const last = key(cursor.y, cursor.m, new Date(cursor.y, cursor.m + 1, 0).getDate());
  const cal = useMyCalendar(first, last);
  const save = useSaveAvailability();
  const [picked, setPicked] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const blocked = useMemo(() => new Map((cal.data?.blocked ?? []).map((b) => [b.date, b.reason])), [cal.data]);
  const jobs = useMemo(() => {
    const m = new Map<string, { id: string; title: string; status: string }[]>();
    for (const j of cal.data?.jobs ?? []) m.set(j.date, [...(m.get(j.date) ?? []), j]);
    return m;
  }, [cal.data]);

  const lead = (new Date(cursor.y, cursor.m, 1).getDay() + 6) % 7; // Monday first
  const count = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const title = new Date(cursor.y, cursor.m, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const move = (by: number) => { setPicked(null); setCursor((c) => { const d = new Date(c.y, c.m + by, 1); return { y: d.getFullYear(), m: d.getMonth() }; }); };

  const apply = async (block: boolean) => {
    if (!picked) return;
    setError(null);
    try {
      await save.mutateAsync(block ? { add: [{ date: picked, reason: reason.trim() || null }] } : { remove: [picked] });
      setPicked(null); setReason('');
    } catch (e) { setError(apiMessage(e, 'Could not update the calendar.')); }
  };

  const pickedJobs = picked ? jobs.get(picked) ?? [] : [];
  const pickedBlocked = picked ? blocked.has(picked) : false;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-semibold">Availability</h1>
        <p className="mt-1 text-sm text-muted-foreground">Mark the days you cannot work. You will not get requests for those days, and customers cannot ask for a package on them. Days with a paid job are marked for you automatically.</p>
      </div>

      <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <Button variant="ghost" size="icon" onClick={() => move(-1)} aria-label="Previous month"><ChevronLeft /></Button>
          <h2 className="font-semibold" aria-live="polite">{title}</h2>
          <Button variant="ghost" size="icon" onClick={() => move(1)} aria-label="Next month"><ChevronRight /></Button>
        </div>
        {cal.isError ? <ErrorState message="We couldn't load your calendar." onRetry={() => void cal.refetch()} /> : (
          <div className={cn('grid grid-cols-7 gap-1 text-center', cal.isPending && 'opacity-60')} role="grid" aria-label={title}>
            {WEEK.map((w) => <div key={w} className="py-1 text-xs font-medium text-muted-foreground">{w}</div>)}
            {Array.from({ length: lead }, (_, i) => <div key={`e${i}`} />)}
            {Array.from({ length: count }, (_, i) => {
              const d = i + 1, k = key(cursor.y, cursor.m, d);
              const past = k < today, isBlocked = blocked.has(k), booked = jobs.has(k);
              return (
                <button key={k} type="button" role="gridcell" disabled={past} onClick={() => { setPicked(k); setError(null); setReason(blocked.get(k) ?? ''); }}
                  aria-label={`${d} ${title}${isBlocked ? ', blocked' : ''}${booked ? ', has a job' : ''}`} aria-selected={picked === k}
                  className={cn('relative grid aspect-square place-items-center rounded-lg border text-sm transition-colors',
                    past && 'cursor-not-allowed border-transparent text-muted-foreground/40',
                    !past && 'hover:border-primary', k === today && 'font-semibold ring-1 ring-primary/50',
                    isBlocked && 'border-destructive/30 bg-destructive/10 text-destructive', booked && !isBlocked && 'border-primary/30 bg-primary/10 text-primary',
                    picked === k && 'ring-2 ring-primary')}>
                  {d}
                  {booked && <span className="absolute bottom-1 size-1 rounded-full bg-primary" />}
                </button>
              );
            })}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5"><span className="size-3 rounded border border-destructive/30 bg-destructive/10" />Blocked by you</span>
          <span className="flex items-center gap-1.5"><span className="size-3 rounded border border-primary/30 bg-primary/10" />Has a job</span>
        </div>
      </section>

      {picked && (
        <section className="rounded-xl border bg-card p-5 shadow-sm" aria-live="polite">
          <h2 className="font-semibold">{new Date(`${picked}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
          {pickedJobs.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm">{pickedJobs.map((j) => <li key={j.id}>Job: <strong>{j.title}</strong> <span className="text-muted-foreground">({j.status.toLowerCase().replace('_', ' ')})</span></li>)}</ul>
          )}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <label htmlFor="av-reason" className="text-sm font-medium">Note for yourself (optional)</label>
              <Input id="av-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={60} placeholder="Family function" />
            </div>
            <div className="flex gap-2">
              <Button onClick={() => void apply(true)} disabled={save.isPending}>{pickedBlocked ? 'Update note' : 'Block this day'}</Button>
              {pickedBlocked && <Button variant="outline" onClick={() => void apply(false)} disabled={save.isPending}>Free this day</Button>}
              <Button variant="ghost" onClick={() => setPicked(null)}>Close</Button>
            </div>
          </div>
          {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
        </section>
      )}
    </div>
  );
}
