import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Check, QrCode, Search, Sparkles, Undo2, UserCheck } from 'lucide-react';
import { ApiError } from '@/api/client';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState, ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useEvent } from '@/features/events/events.api';
import { useSubEvents } from '@/features/events/events.api';
import { PassDialog } from '@/features/qr/PassDialog';
import { useAttendanceLog, useGenerateApproved, useLive, useManualCheckIn, usePasses, useUndoCheckIn, type AttendanceRow } from '@/features/qr/qr.api';
import { useOrg } from '@/hooks/useOrg';
import { useDebounce } from '@/hooks/useDebounce';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/format';

function Kpi({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: string }) {
  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={cn('mt-1 font-heading text-4xl font-semibold tabular-nums', tone)}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Pager({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  return (
    <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
      <span>{total} total</span>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <span className="tabular-nums">{page} / {pages}</span>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
}

export function AttendancePage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const canView = can(PERMISSIONS.ATTENDANCE_VIEW, eventId);
  const canPasses = can(PERMISSIONS.QR_GENERATE, eventId);
  const canManage = can(PERMISSIONS.ATTENDANCE_MANAGE, eventId);
  const event = useEvent(org.id, eventId);
  const subEvents = useSubEvents(org.id, eventId);
  const live = useLive(org.id, eventId, canView);

  const [tab, setTab] = useState<'passes' | 'checkins'>(canPasses ? 'passes' : 'checkins');
  const [search, setSearch] = useState('');
  const q = useDebounce(search.trim(), 300);
  const [page, setPage] = useState(1);
  const [scope, setScope] = useState('');
  const [openPass, setOpenPass] = useState<string | null>(null);
  const [undo, setUndo] = useState<AttendanceRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const passes = usePasses(org.id, eventId, { q, page }, canPasses && tab === 'passes');
  const log = useAttendanceLog(org.id, eventId, { q, scope, page }, canView && tab === 'checkins');
  const generate = useGenerateApproved(org.id, eventId);
  const manual = useManualCheckIn(org.id, eventId);
  const undoMut = useUndoCheckIn(org.id, eventId);

  if (!canView) return <PermissionDenied />;
  const scopeName = (s: string) => (s === 'EVENT' ? 'Entrance' : subEvents.data?.find((x) => x.id === s)?.name ?? 'Session');
  const eventName = event.data?.event.name ?? 'Event';
  const l = live.data;

  return (
    <div>
      <h2 className="text-xl font-semibold">Passes &amp; attendance</h2>
      <p className="mt-1 text-sm text-muted-foreground">QR passes for approved people, and who has checked in.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Approved" value={l?.registrations.approved ?? '–'} />
        <Kpi label="QR passes" value={l?.registrations.passes ?? '–'} />
        <Kpi label="Checked in" value={l?.checkedIn ?? '–'} tone="text-success" />
        <Kpi label="Attendance rate" value={l?.attendanceRate == null ? '–' : `${l.attendanceRate}%`} hint="of approved people" />
      </div>

      {l && l.activeSessions.length + l.upcoming.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">Session check-ins are counted separately from the entrance.</p>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border p-0.5" role="tablist">
          {canPasses && <button role="tab" aria-selected={tab === 'passes'} onClick={() => { setTab('passes'); setPage(1); }} className={cn('rounded-md px-3.5 py-1.5 text-sm transition-colors', tab === 'passes' ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground')}>Passes</button>}
          <button role="tab" aria-selected={tab === 'checkins'} onClick={() => { setTab('checkins'); setPage(1); }} className={cn('rounded-md px-3.5 py-1.5 text-sm transition-colors', tab === 'checkins' ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground')}>Check-ins</button>
        </div>
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search by name" className="pl-8" placeholder="Search by name" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        {tab === 'checkins' && (
          <select aria-label="Filter by place" className="h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm" value={scope} onChange={(e) => { setScope(e.target.value); setPage(1); }}>
            <option value="">All places</option>
            <option value="EVENT">Entrance</option>
            {subEvents.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        {tab === 'passes' && canPasses && (
          <Button variant="outline" className="ml-auto" disabled={generate.isPending} onClick={() => generate.mutate(undefined, { onSuccess: (r) => setNotice(r.created ? `Created ${r.created} new pass${r.created === 1 ? '' : 'es'}.` : 'Everyone approved already has a pass.'), onError: (e) => setNotice(e instanceof ApiError ? e.message : 'Could not generate passes.') })}>
            <Sparkles /> Generate for approved
          </Button>
        )}
      </div>
      {notice && <p role="status" className="mt-3 text-sm text-muted-foreground">{notice}</p>}

      <div className="mt-4">
        {tab === 'passes' && canPasses && (
          <>
            {passes.isPending && <ListSkeleton />}
            {passes.isError && <ErrorState message={passes.error.message} onRetry={() => void passes.refetch()} />}
            {passes.data && passes.data.total === 0 && (
              <div className="rounded-xl border bg-card shadow-sm">
                <EmptyState title={q ? 'No matching passes' : 'No passes yet'}>{q ? 'Try a different name.' : 'Passes are created automatically when you approve a registration. Approved earlier? Use "Generate for approved".'}</EmptyState>
              </div>
            )}
            {passes.data && passes.data.total > 0 && (
              <ul className="divide-y rounded-xl border bg-card shadow-sm">
                {passes.data.items.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                    <span className="min-w-0 flex-1 basis-40">
                      <span className="block truncate font-medium">{p.label}</span>
                      <span className="text-xs text-muted-foreground">{p.subjectType === 'SUBMISSION' ? 'Registration' : 'Record'} · issued {formatDateTime(p.createdAt)}</span>
                    </span>
                    {p.status === 'REVOKED' ? <span className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-medium text-destructive">Revoked</span>
                      : p.checkedInAt ? <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-0.5 text-xs font-medium text-success"><Check className="size-3" />In {formatDateTime(p.checkedInAt)}</span>
                      : <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">Not arrived</span>}
                    <div className="flex gap-1">
                      <Button variant="outline" size="sm" onClick={() => setOpenPass(p.id)}><QrCode /> Pass</Button>
                      {canManage && p.status === 'ACTIVE' && !p.checkedInAt && (
                        <Button variant="ghost" size="sm" disabled={manual.isPending} onClick={() => manual.mutate({ passId: p.id }, { onSuccess: () => setNotice(`${p.label} checked in.`), onError: (e) => setNotice(e instanceof ApiError ? e.message : 'Could not check in.') })}><UserCheck /> Check in</Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {passes.data && <Pager page={page} total={passes.data.total} pageSize={passes.data.pageSize} onPage={setPage} />}
          </>
        )}

        {tab === 'checkins' && (
          <>
            {log.isPending && <ListSkeleton />}
            {log.isError && <ErrorState message={log.error.message} onRetry={() => void log.refetch()} />}
            {log.data && log.data.total === 0 && <div className="rounded-xl border bg-card shadow-sm"><EmptyState title="No check-ins yet">When people are scanned in, they appear here in real time.</EmptyState></div>}
            {log.data && log.data.total > 0 && (
              <ul className="divide-y rounded-xl border bg-card shadow-sm">
                {log.data.items.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                    <span className="min-w-0 flex-1 basis-40"><span className="block truncate font-medium">{r.label}</span><span className="text-xs text-muted-foreground">{scopeName(r.scope)} · {formatDateTime(r.checkedInAt)}</span></span>
                    {r.method === 'MANUAL' && <span className="rounded-full bg-muted px-2 py-0.5 text-xs">By hand</span>}
                    {r.syncedLate && <span className="rounded-full bg-info/15 px-2 py-0.5 text-xs text-info">Scanned offline</span>}
                    {canManage && <Button variant="ghost" size="icon-sm" aria-label={`Undo check-in for ${r.label}`} onClick={() => setUndo(r)}><Undo2 /></Button>}
                  </li>
                ))}
              </ul>
            )}
            {log.data && <Pager page={page} total={log.data.total} pageSize={log.data.pageSize} onPage={setPage} />}
          </>
        )}
      </div>

      <PassDialog passId={openPass} eventId={eventId} eventName={eventName} onOpenChange={(o) => !o && setOpenPass(null)} />
      <ConfirmDialog
        open={undo !== null} onOpenChange={(o) => !o && setUndo(null)} title={`Undo ${undo?.label ?? ''}'s check-in?`}
        description="They will show as not arrived and can be scanned in again." confirmLabel="Undo check-in" pending={undoMut.isPending}
        onConfirm={() => undo && undoMut.mutate(undo.id, { onSuccess: () => setUndo(null) })}
      />
    </div>
  );
}
