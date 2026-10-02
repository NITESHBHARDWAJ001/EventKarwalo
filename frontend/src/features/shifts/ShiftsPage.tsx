import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Pencil, Plus, Trash2, UserPlus, X } from 'lucide-react';
import { ApiError } from '@/api/client';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState, ErrorState, ListSkeleton, PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PERMISSIONS } from '@/config/permissions';
import { useOrg } from '@/hooks/useOrg';
import { cn } from '@/lib/utils';
import { formatDateTime, fromLocalInput, toLocalInput } from '@/utils/format';
import { useEligibleVolunteers, useShiftMutations, useShifts, type Shift } from './shifts.api';

const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');

function ShiftDialog({ open, onOpenChange, shift, eventId }: { open: boolean; onOpenChange: (o: boolean) => void; shift: Shift | null; eventId: string }) {
  const { org } = useOrg();
  const m = useShiftMutations(org.id, eventId);
  const [title, setTitle] = useState(shift?.title ?? '');
  const [location, setLocation] = useState(shift?.location ?? '');
  const [startsAt, setStartsAt] = useState(shift ? toLocalInput(shift.startsAt) : '');
  const [endsAt, setEndsAt] = useState(shift ? toLocalInput(shift.endsAt) : '');
  const [capacity, setCapacity] = useState(String(shift?.capacity ?? 2));
  const [description, setDescription] = useState(shift?.description ?? '');
  const [error, setError] = useState<string | null>(null);
  const pending = m.create.isPending || m.update.isPending;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const cap = Number(capacity);
    const s = fromLocalInput(startsAt); const en = fromLocalInput(endsAt);
    if (title.trim().length < 2) return setError('Give the shift a name.');
    if (!s || !en) return setError('Choose a start and an end time.');
    if (!Number.isInteger(cap) || cap < 1) return setError('Capacity must be a whole number, at least 1.');
    const body = { title: title.trim(), location: location.trim() || null, description: description.trim() || null, startsAt: s, endsAt: en, capacity: cap };
    setError(null);
    const opts = { onSuccess: () => onOpenChange(false), onError: (err: unknown) => setError(errText(err)) };
    if (shift) m.update.mutate({ id: shift.id, patch: body }, opts); else m.create.mutate(body, opts);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <DialogHeader>
            <DialogTitle>{shift ? 'Edit shift' : 'New shift'}</DialogTitle>
            <DialogDescription>Volunteers pick shifts from their portal. Nobody can hold two overlapping shifts.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="sh-title">Name</Label><Input id="sh-title" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Registration desk, morning" /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="sh-start">Starts</Label><Input id="sh-start" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="sh-end">Ends</Label><Input id="sh-end" type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} /></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
            <div className="space-y-1.5"><Label htmlFor="sh-loc">Where</Label><Input id="sh-loc" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Main gate" /></div>
            <div className="space-y-1.5"><Label htmlFor="sh-cap">People needed</Label><Input id="sh-cap" type="number" min={1} value={capacity} onChange={(e) => setCapacity(e.target.value)} /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="sh-desc">What they will do</Label><Textarea id="sh-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save shift'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ShiftCard({ shift, eventId, canEdit, canAssign, canDelete, onEdit, onDelete }: {
  shift: Shift; eventId: string; canEdit: boolean; canAssign: boolean; canDelete: boolean; onEdit: () => void; onDelete: () => void;
}) {
  const { org } = useOrg();
  const m = useShiftMutations(org.id, eventId);
  const eligible = useEligibleVolunteers(org.id, eventId, canAssign);
  const [pick, setPick] = useState('');
  const [error, setError] = useState<string | null>(null);
  const full = shift.people.length >= shift.capacity;
  const options = (eligible.data ?? []).filter((v) => !shift.people.some((p) => p.userId === v.id));

  return (
    <li className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{shift.title}</p>
          <p className="text-sm text-muted-foreground">{timeOf(shift.startsAt)} – {timeOf(shift.endsAt)}{shift.location ? ` · ${shift.location}` : ''}</p>
          {shift.description && <p className="mt-1 text-sm text-muted-foreground">{shift.description}</p>}
        </div>
        <div className="flex items-center gap-2">
          <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', full ? 'bg-success/15 text-success' : 'bg-warning/15 text-warning')}>{shift.people.length}/{shift.capacity} {full ? 'filled' : 'needed'}</span>
          {canEdit && <Button variant="ghost" size="icon" aria-label={`Edit ${shift.title}`} onClick={onEdit}><Pencil /></Button>}
          {canDelete && <Button variant="ghost" size="icon" aria-label={`Delete ${shift.title}`} onClick={onDelete}><Trash2 /></Button>}
        </div>
      </div>

      {shift.people.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {shift.people.map((p) => (
            <li key={p.userId} className="inline-flex items-center gap-1 rounded-full bg-muted py-1 pr-1 pl-3 text-sm" title={p.email}>
              {p.name}{p.assignedByOrganizer && <span className="text-xs text-muted-foreground"> (assigned)</span>}
              {canAssign && <button type="button" aria-label={`Remove ${p.name}`} disabled={m.unassign.isPending} onClick={() => m.unassign.mutate({ id: shift.id, userId: p.userId }, { onError: (e) => setError(errText(e)) })} className="grid size-6 place-items-center rounded-full hover:bg-background"><X className="size-3.5" /></button>}
            </li>
          ))}
        </ul>
      )}

      {canAssign && !full && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select aria-label={`Add a volunteer to ${shift.title}`} value={pick} onChange={(e) => setPick(e.target.value)} className="h-9 min-w-48 rounded-lg border border-input bg-transparent px-2 text-sm">
            <option value="">{options.length ? 'Add a volunteer…' : 'No approved volunteers to add'}</option>
            {options.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <Button size="sm" variant="outline" disabled={!pick || m.assign.isPending} onClick={() => m.assign.mutate({ id: shift.id, userId: pick }, { onSuccess: () => setPick(''), onError: (e) => setError(errText(e)) })}><UserPlus /> Add</Button>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </li>
  );
}

/** Organizer view of volunteer shifts: create slots, see who holds them, assign or remove people. */
export function ShiftsPage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const allowed = can(PERMISSIONS.TASK_VIEW, eventId);
  const q = useShifts(org.id, eventId, allowed);
  const m = useShiftMutations(org.id, eventId);
  const [editing, setEditing] = useState<Shift | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Shift | null>(null);

  if (!allowed) return <PermissionDenied />;
  if (q.isPending) return <ListSkeleton rows={3} />;
  if (q.isError) return <ErrorState message={errText(q.error)} onRetry={() => void q.refetch()} />;

  const canCreate = can(PERMISSIONS.TASK_CREATE, eventId);
  const days = [...new Set(q.data.map((s) => dayOf(s.startsAt)))];
  const filled = q.data.reduce((n, s) => n + Math.min(s.people.length, s.capacity), 0);
  const needed = q.data.reduce((n, s) => n + s.capacity, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold">Volunteer shifts</h2>
          <p className="text-sm text-muted-foreground">{q.data.length ? `${filled} of ${needed} places filled.` : 'Time slots volunteers sign up for.'} Only approved volunteers can take a shift.</p>
        </div>
        {canCreate && <Button onClick={() => setEditing('new')}><Plus /> New shift</Button>}
      </div>

      {q.data.length === 0 ? (
        <div className="rounded-xl border bg-card shadow-sm">
          <EmptyState title="No shifts yet" action={canCreate ? <Button onClick={() => setEditing('new')}><Plus /> Create a shift</Button> : undefined}>
            Create time slots (registration desk, stage, logistics) with the number of people you need. Approved volunteers pick them from their portal.
          </EmptyState>
        </div>
      ) : days.map((d) => (
        <section key={d}>
          <h3 className="mb-2 text-sm font-medium text-muted-foreground">{d}</h3>
          <ul className="space-y-3">
            {q.data.filter((s) => dayOf(s.startsAt) === d).map((s) => (
              <ShiftCard key={s.id} shift={s} eventId={eventId} canEdit={can(PERMISSIONS.TASK_UPDATE, eventId)} canAssign={can(PERMISSIONS.TASK_ASSIGN, eventId)} canDelete={can(PERMISSIONS.TASK_DELETE, eventId)} onEdit={() => setEditing(s)} onDelete={() => setDeleting(s)} />
            ))}
          </ul>
        </section>
      ))}

      {editing && <ShiftDialog key={editing === 'new' ? 'new' : editing.id} open onOpenChange={(o) => !o && setEditing(null)} shift={editing === 'new' ? null : editing} eventId={eventId} />}
      <ConfirmDialog
        open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this shift?" description={deleting ? `"${deleting.title}" (${formatDateTime(deleting.startsAt)}) and its ${deleting.people.length} sign-up${deleting.people.length === 1 ? '' : 's'} will be removed.` : ''}
        confirmLabel="Delete" pending={m.remove.isPending}
        onConfirm={() => deleting && m.remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
      />
    </div>
  );
}
