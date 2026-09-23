import { useEffect, useState } from 'react';
import { ApiError } from '@/api/client';
import { PeoplePicker } from '@/components/PeoplePicker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { usePeople } from '@/features/assignments/people.api';
import { KIND_LABEL } from '@/features/events/events.constants';
import { useOrg } from '@/hooks/useOrg';
import { formatDateTime, fromLocalInput, toLocalInput } from '@/utils/format';
import { ROLES, useSetPeople, useSetSlot, type ScheduleItem, type ScheduleRole } from './schedule.api';

type PeopleState = Record<ScheduleRole, string[]>;
const idsOf = (item: ScheduleItem): PeopleState =>
  Object.fromEntries(ROLES.map((r) => [r.key, item.people[r.key].map((p) => p.id)])) as PeopleState;

interface Props {
  eventId: string;
  item: ScheduleItem | null;
  canEdit: boolean;
  rooms: string[];
  onOpenChange: (open: boolean) => void;
}

export function SlotDialog({ eventId, item, canEdit, rooms, onOpenChange }: Props) {
  const { org } = useOrg();
  const people = usePeople(org.id, eventId, canEdit && item !== null);
  const setSlot = useSetSlot(org.id, eventId);
  const setPeople = useSetPeople(org.id, eventId);

  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [location, setLocation] = useState('');
  const [assigned, setAssigned] = useState<PeopleState>({ speaker: [], judge: [], host: [], volunteer: [] });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!item) return;
    setStartsAt(toLocalInput(item.startsAt));
    setEndsAt(toLocalInput(item.endsAt));
    setLocation(item.location ?? '');
    setAssigned(idsOf(item));
    setError(null);
  }, [item]);

  if (!item) return <Dialog open={false} onOpenChange={onOpenChange}><DialogContent /></Dialog>;

  const save = async (clear = false) => {
    setError(null);
    if (!clear && (!!startsAt !== !!endsAt)) return setError('Set both a start and an end.');
    if (!clear && startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) return setError('End must be after the start.');
    setSaving(true);
    try {
      const slot = clear
        ? { startsAt: null, endsAt: null, location: null }
        : { startsAt: fromLocalInput(startsAt), endsAt: fromLocalInput(endsAt), location: location.trim() || null };
      const slotChanged = clear || slot.startsAt !== item.startsAt || slot.endsAt !== item.endsAt || slot.location !== item.location;
      if (slotChanged) await setSlot.mutateAsync({ id: item.id, slot });
      if (!clear) {
        const before = idsOf(item);
        for (const r of ROLES) {
          if ([...assigned[r.key]].sort().join() !== [...before[r.key]].sort().join()) {
            await setPeople.mutateAsync({ id: item.id, role: r.key, userIds: assigned[r.key] });
          }
        }
      }
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save the schedule.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{item.name}</DialogTitle>
          <DialogDescription>{KIND_LABEL[item.kind]}{item.startsAt ? ` · ${formatDateTime(item.startsAt)}` : ' · not scheduled yet'}</DialogDescription>
        </DialogHeader>

        {canEdit ? (
          <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="sl-start">Starts</Label><Input id="sl-start" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="sl-end">Ends</Label><Input id="sl-end" type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} /></div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sl-room">Room</Label>
              <Input id="sl-room" list="rooms" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Where does it happen?" />
              <datalist id="rooms">{rooms.map((r) => <option key={r} value={r} />)}</datalist>
            </div>
            {ROLES.map((r) => (
              <div key={r.key} className="space-y-1.5">
                <Label>{r.label}</Label>
                <PeoplePicker label={r.label.replace(/s$/, '').toLowerCase()} people={people.data ?? []} value={assigned[r.key]} onChange={(ids) => setAssigned((a) => ({ ...a, [r.key]: ids }))} />
              </div>
            ))}
            {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
            <div className="flex items-center justify-between gap-2 pt-1">
              {item.startsAt ? <Button type="button" variant="ghost" onClick={() => void save(true)} disabled={saving}>Remove from schedule</Button> : <span />}
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
                <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
              </div>
            </div>
          </form>
        ) : (
          <dl className="space-y-3 text-sm">
            {item.location && <div><dt className="text-xs font-medium text-muted-foreground">Room</dt><dd>{item.location}</dd></div>}
            {item.description && <div><dt className="text-xs font-medium text-muted-foreground">About</dt><dd className="whitespace-pre-line">{item.description}</dd></div>}
            {ROLES.filter((r) => item.people[r.key].length > 0).map((r) => (
              <div key={r.key}><dt className="text-xs font-medium text-muted-foreground">{r.label}</dt><dd>{item.people[r.key].map((p) => p.name).join(', ')}</dd></div>
            ))}
          </dl>
        )}
      </DialogContent>
    </Dialog>
  );
}
