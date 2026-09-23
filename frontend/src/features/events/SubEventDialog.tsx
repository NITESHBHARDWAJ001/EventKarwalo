import { useEffect, useState } from 'react';
import type { SubEvent, SubEventKind } from '@/api/types';
import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { fromLocalInput, toLocalInput } from '@/utils/format';
import { useSaveSubEvent } from './events.api';
import { KIND_LABEL } from './events.constants';

interface Props {
  orgId: string;
  eventId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Existing item to edit; omit to create. */
  item?: SubEvent;
  /** When creating, nest under this parent. */
  parent?: SubEvent;
}

const selectClass =
  'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

export function SubEventDialog({ orgId, eventId, open, onOpenChange, item, parent }: Props) {
  const save = useSaveSubEvent(orgId, eventId);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<SubEventKind>('SUB_EVENT');
  const [location, setLocation] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Reset the form each time the dialog opens for a different target.
  useEffect(() => {
    if (!open) return;
    setName(item?.name ?? '');
    setKind(item?.kind ?? (parent ? 'SESSION' : 'SUB_EVENT'));
    setLocation(item?.location ?? '');
    setStartsAt(toLocalInput(item?.startsAt ?? null));
    setEndsAt(toLocalInput(item?.endsAt ?? null));
    setDescription(item?.description ?? '');
    setError(null);
  }, [open, item, parent]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Give it a name (2+ characters).');
    if (startsAt && endsAt && new Date(endsAt) < new Date(startsAt)) return setError('End must be after the start.');
    save.mutate(
      {
        id: item?.id,
        input: {
          name: name.trim(), kind, location: location || null, description: description || null,
          startsAt: fromLocalInput(startsAt), endsAt: fromLocalInput(endsAt),
          ...(item ? {} : { parentId: parent?.id ?? null }),
        },
      },
      {
        onSuccess: () => onOpenChange(false),
        onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not save. Please try again.'),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <DialogHeader>
            <DialogTitle>{item ? `Edit ${KIND_LABEL[item.kind].toLowerCase()}` : parent ? `Add to ${parent.name}` : 'Add to structure'}</DialogTitle>
            <DialogDescription>Times are optional and can be scheduled later.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
            <div className="space-y-1.5">
              <Label htmlFor="se-name">Name</Label>
              <Input id="se-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="se-kind">Type</Label>
              <select id="se-kind" className={selectClass} value={kind} onChange={(e) => setKind(e.target.value as SubEventKind)}>
                {(Object.keys(KIND_LABEL) as SubEventKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="se-loc">Location</Label>
            <Input id="se-loc" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Room or venue" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="se-start">Starts</Label><Input id="se-start" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="se-end">Ends</Label><Input id="se-end" type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} /></div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="se-desc">Description</Label>
            <Textarea id="se-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
