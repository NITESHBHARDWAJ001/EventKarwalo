import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Camera, CameraOff, Check, CloudOff, Clock, RefreshCw, ScanLine, ShieldAlert, Volume2, VolumeX, X } from 'lucide-react';
import { ApiError } from '@/api/client';
import { EmptyState, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { queueRepository, scanRepository } from '@/db/indexeddb/repositories/qr.repository';
import { rosterRepository } from '@/db/indexeddb/repositories/roster.repository';
import type { LocalResult, LocalScan } from '@/db/indexeddb/schemas';
import { useEvent } from '@/features/events/events.api';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { useConnectivity } from '@/sync/connectivity';
import { syncManager, useSyncState } from '@/sync/sync-manager';
import { CameraScanner } from './CameraScanner';
import { scanFeedback, setSoundEnabled, soundEnabled } from './feedback';
import { scanToken, type ScanView } from './local-scan';

const RESULT_UI: Record<LocalResult, { title: string; tone: string; icon: typeof Check }> = {
  checked_in: { title: 'Checked in', tone: 'bg-success text-white', icon: Check },
  already_checked_in: { title: 'Already checked in', tone: 'bg-warning text-white', icon: Clock },
  pending_verification: { title: 'Recorded, will verify', tone: 'bg-warning text-white', icon: CloudOff },
  invalid: { title: 'Not a valid pass', tone: 'bg-destructive text-white', icon: X },
  revoked: { title: 'Pass revoked', tone: 'bg-destructive text-white', icon: ShieldAlert },
  not_approved: { title: 'Registration not approved', tone: 'bg-destructive text-white', icon: ShieldAlert },
  rejected: { title: 'Refused by the server', tone: 'bg-destructive text-white', icon: ShieldAlert },
};

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
const shortTime = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

export function CheckInPage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const event = useEvent(org.id, eventId);
  const online = useConnectivity();
  const sync = useSyncState();
  const allowed = can(PERMISSIONS.QR_SCAN, eventId);

  const [scope, setScope] = useState('EVENT');
  const [last, setLast] = useState<ScanView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const [code, setCode] = useState('');
  const [sound, setSound] = useState(soundEnabled);
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);

  useEffect(() => (allowed ? syncManager.start(org.id, eventId) : undefined), [allowed, org.id, eventId]);

  const meta = useLiveQuery(() => rosterRepository.meta(eventId), [eventId]);
  const passCount = useLiveQuery(() => rosterRepository.count(eventId), [eventId]);
  const pending = useLiveQuery(() => queueRepository.count(eventId), [eventId]) ?? 0;
  const recent = useLiveQuery(() => scanRepository.recent(eventId, 12), [eventId]) ?? [];
  const attention = useLiveQuery(() => scanRepository.needsAttention(eventId), [eventId]) ?? [];
  const checkedHere = useLiveQuery(() => scanRepository.recent(eventId, 1000).then((r) => r.filter((s) => s.result === 'checked_in').length), [eventId]) ?? 0;

  if (!allowed) return <PermissionDenied />;
  const features = event.data?.features;
  if (features && (!features.qr_enabled || !features.attendance_enabled)) {
    return <div className="rounded-xl border bg-card shadow-sm"><EmptyState title="Check-in is turned off">Turn on the QR passes and Attendance modules in the event settings.</EmptyState></div>;
  }

  const submit = async (raw: string) => {
    if (!raw.trim() || busy.current) return;
    busy.current = true;
    setError(null);
    try {
      const view = await scanToken({ orgId: org.id, eventId, raw, scope });
      setLast(view);
      scanFeedback(view.result);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not process that scan.');
    } finally {
      busy.current = false;
      setCode('');
      input.current?.focus();
    }
  };

  const ui = last ? RESULT_UI[last.result] : null;
  const Icon = ui?.icon;
  const sessions = meta?.sessions ?? [];
  const ready = (passCount ?? 0) > 0;

  return (
    <div className="mx-auto max-w-xl space-y-4">
      {/* Status strip: the thing a volunteer glances at to trust the screen */}
      <div className="flex flex-wrap items-center gap-2 text-sm" role="status" aria-live="polite">
        <span className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium', online ? 'bg-success/15 text-success' : 'bg-warning/20 text-warning')}>
          <span className={cn('size-2 rounded-full', online ? 'bg-success' : 'bg-warning')} />{online ? 'Online' : 'Offline'}
        </span>
        <span className={cn('rounded-full px-3 py-1', pending > 0 ? 'bg-info/15 text-info' : 'bg-muted text-muted-foreground')}>
          {sync.syncing ? 'Syncing…' : pending > 0 ? `${pending} waiting to sync` : 'All synced'}
        </span>
        <span className="text-xs text-muted-foreground">{checkedHere} checked in on this device</span>
        <div className="ml-auto flex gap-1">
          <Button variant="ghost" size="icon-sm" aria-label={sound ? 'Mute scan sounds' : 'Unmute scan sounds'} onClick={() => { setSound(!sound); setSoundEnabled(!sound); }}>{sound ? <Volume2 /> : <VolumeX />}</Button>
          <Button variant="ghost" size="icon-sm" aria-label="Sync now" disabled={!online || sync.syncing} onClick={() => { void syncManager.kick(); void syncManager.refresh(); }}><RefreshCw className={cn(sync.syncing && 'animate-spin')} /></Button>
        </div>
      </div>
      {sync.lastError && pending > 0 && <p className="rounded-lg bg-warning/15 px-3 py-2 text-sm text-warning">Couldn't reach the server ({sync.lastError}). Your scans are safe on this device and will upload automatically.</p>}

      {!ready && (
        <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm">
          <p className="font-medium">{online ? 'Downloading the pass list…' : 'Not ready to scan offline yet'}</p>
          <p className="mt-0.5 text-muted-foreground">{online ? 'This takes a moment. Then scanning works even without a signal.' : 'Connect once so this device can download the list of valid passes.'}</p>
        </div>
      )}

      {/* Result */}
      <div aria-live="assertive" className="min-h-28">
        {ui && Icon && last ? (
          <div className={cn('flex items-center gap-4 rounded-2xl p-5 shadow-md', ui.tone)}>
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-white/20"><Icon className="size-8" /></span>
            <div className="min-w-0">
              <p className="text-sm font-medium opacity-90">{ui.title}</p>
              <p className="truncate font-heading text-2xl font-semibold">{last.label ?? (last.result === 'invalid' ? 'Unknown code' : 'Unknown person')}</p>
              <p className="text-sm opacity-90">
                {last.result === 'already_checked_in' ? `First scanned at ${time(last.at)}` : time(last.at)}
                {last.queued && ' · waiting to sync'}
              </p>
              {last.note && <p className="mt-1 text-xs opacity-90">{last.note}</p>}
            </div>
          </div>
        ) : (
          <div className="grid min-h-28 place-items-center rounded-2xl border-2 border-dashed p-5 text-center text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-2"><ScanLine className="size-5" />Scan a pass to check someone in</span>
          </div>
        )}
        {error && <p role="alert" className="mt-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="scope" className="text-sm font-medium">Check people in to</label>
        <select id="scope" value={scope} onChange={(e) => setScope(e.target.value)} className="h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base">
          <option value="EVENT">Main entrance</option>
          {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}{s.startsAt ? ` · ${shortTime(s.startsAt)}` : ''}</option>)}
        </select>
      </div>

      {camera ? <CameraScanner onScan={(t) => void submit(t)} /> : null}
      <Button variant={camera ? 'outline' : 'default'} className="h-12 w-full text-base" onClick={() => setCamera((c) => !c)}>
        {camera ? <><CameraOff /> Stop camera</> : <><Camera /> Scan with camera</>}
      </Button>

      {/* Keyboard-wedge scanners type the code and press Enter; so can a human. */}
      <form onSubmit={(e) => { e.preventDefault(); void submit(code); }} className="flex gap-2">
        <Input ref={input} aria-label="Pass code" className="h-11 font-mono text-base" placeholder="Scan or type a pass code" value={code} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(e) => setCode(e.target.value)} />
        <Button type="submit" className="h-11" disabled={!code.trim()}>Check in</Button>
      </form>

      {attention.length > 0 && (
        <section aria-label="Needs attention" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4">
          <h2 className="flex items-center gap-2 font-sans text-sm font-semibold text-destructive"><AlertTriangle className="size-4" />{attention.length} scan{attention.length === 1 ? '' : 's'} the server refused</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">These were accepted offline but the server said no. Check the person's pass in person.</p>
          <ul className="mt-3 space-y-2">
            {attention.map((s) => (
              <li key={s.id} className="flex items-start justify-between gap-3 rounded-lg bg-card p-3 text-sm">
                <span><span className="block font-medium">{s.label ?? 'Unknown pass'}</span><span className="text-xs text-muted-foreground">{shortTime(s.at)} · {s.note}</span></span>
                <Button size="sm" variant="ghost" onClick={() => void scanRepository.update(s.id, { dismissed: true })}>Dismiss</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Recent scans">
        <h2 className="mb-2 font-sans text-sm font-semibold">Recent scans</h2>
        {recent.length === 0 ? <p className="text-sm text-muted-foreground">Nothing scanned yet.</p> : (
          <ul className="divide-y rounded-xl border bg-card">
            {recent.map((s: LocalScan) => (
              <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0"><span className="block truncate font-medium">{s.label ?? 'Unknown'}</span><span className="text-xs text-muted-foreground">{shortTime(s.at)}{s.note ? ` · ${s.note}` : ''}</span></span>
                <span className="flex shrink-0 items-center gap-2">
                  {!s.synced && <span className="rounded-full bg-info/15 px-2 py-0.5 text-[11px] text-info">waiting</span>}
                  <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', RESULT_UI[s.result].tone)}>{RESULT_UI[s.result].title}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="pb-4 text-center text-xs text-muted-foreground">
        {ready
          ? `Ready offline · ${passCount} passes · updated ${meta ? shortTime(meta.fetchedAt) : '…'}`
          : 'Pass list not downloaded yet'}
      </p>
    </div>
  );
}
