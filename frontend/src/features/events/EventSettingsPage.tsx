import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ApiError } from '@/api/client';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PermissionDenied } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { fromLocalInput, toLocalInput } from '@/utils/format';
import { useCloneEvent, useDeleteEvent, useEvent, useSetModules, useUpdateEvent } from './events.api';
import { EVENT_MODULES, STATUS_META } from './events.constants';
import { StatusBadge } from './EventCard';
import { eventDetailsSchema, type EventDetailsParsed, type EventDetailsValues } from './events.schemas';

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-6 shadow-sm">
      <h2 className="text-lg font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function CloneEventDialog({ open, onOpenChange, sourceName }: { open: boolean; onOpenChange: (o: boolean) => void; sourceName: string }) {
  const { eventId = '' } = useParams();
  const { org } = useOrg();
  const navigate = useNavigate();
  const clone = useCloneEvent(org.id, eventId);
  const [name, setName] = useState(`${sourceName} (copy)`);
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 3) return setError('Give the new event a name.');
    clone.mutate(
      { name: name.trim(), startsAt: fromLocalInput(startsAt), endsAt: fromLocalInput(endsAt) },
      {
        onSuccess: (event) => { onOpenChange(false); navigate(`/o/${org.slug}/events/${event.id}/overview`); },
        onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not clone the event.'),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-5" noValidate>
          <DialogHeader>
            <DialogTitle>Clone this event</DialogTitle>
            <DialogDescription>Copies structure, forms, collections, tasks and the public page — as drafts, with nobody registered yet.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="cl-name">New event name</Label>
            <Input id="cl-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="cl-start">Starts</Label><Input id="cl-start" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="cl-end">Ends</Label><Input id="cl-end" type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} /></div>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={clone.isPending}>{clone.isPending ? 'Cloning…' : 'Clone event'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EventSettingsPage() {
  const { eventId = '' } = useParams();
  const { org, can } = useOrg();
  const navigate = useNavigate();
  const { data } = useEvent(org.id, eventId);
  const update = useUpdateEvent(org.id, eventId);
  const modules = useSetModules(org.id, eventId);
  const del = useDeleteEvent(org.id, eventId);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const form = useForm<EventDetailsValues, unknown, EventDetailsParsed>({ resolver: zodResolver(eventDetailsSchema) });
  const { register, handleSubmit, reset, formState: { errors, isDirty } } = form;

  const event = data?.event;
  useEffect(() => {
    if (!event) return;
    reset({
      name: event.name,
      startsAt: toLocalInput(event.startsAt),
      endsAt: toLocalInput(event.endsAt),
      location: event.location ?? '',
      expectedParticipants: event.expectedParticipants ?? undefined,
      description: event.description ?? '',
    });
  }, [event, reset]);

  if (!data || !event) return null;
  if (!can(PERMISSIONS.EVENT_UPDATE, eventId)) return <PermissionDenied />;

  const onSave = (v: EventDetailsParsed) => {
    setError(null);
    update.mutate(
      {
        name: v.name,
        description: v.description || null,
        location: v.location || null,
        startsAt: fromLocalInput(v.startsAt),
        endsAt: fromLocalInput(v.endsAt),
        expectedParticipants: v.expectedParticipants ?? null,
      },
      {
        onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 2000); },
        onError: (e) => setError(e instanceof ApiError ? e.message : 'Could not save changes.'),
      },
    );
  };

  const next = STATUS_META[event.status].next;

  return (
    <div className="max-w-3xl space-y-6">
      <Section title="Status" description="Controls whether the event is visible and how it is operated.">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <StatusBadge status={event.status} />
          <div className="flex gap-2">
            {event.status === 'PUBLISHED' && <Button variant="outline" onClick={() => update.mutate({ status: 'DRAFT' })} disabled={update.isPending}>Unpublish</Button>}
            {next && <Button onClick={() => update.mutate({ status: next.to })} disabled={update.isPending}>{next.label}</Button>}
          </div>
        </div>
      </Section>

      <Section title="Details">
        <form onSubmit={handleSubmit(onSave)} className="space-y-5" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="s-name">Name</Label>
            <Input id="s-name" {...register('name')} />
            {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="s-start">Starts</Label><Input id="s-start" type="datetime-local" {...register('startsAt')} /></div>
            <div className="space-y-1.5">
              <Label htmlFor="s-end">Ends</Label><Input id="s-end" type="datetime-local" {...register('endsAt')} />
              {errors.endsAt && <p className="text-xs text-destructive">{errors.endsAt.message}</p>}
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-[1fr_11rem]">
            <div className="space-y-1.5"><Label htmlFor="s-loc">Location</Label><Input id="s-loc" {...register('location')} /></div>
            <div className="space-y-1.5"><Label htmlFor="s-exp">Expected people</Label><Input id="s-exp" type="number" min={1} {...register('expectedParticipants')} /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="s-desc">Description</Label><Textarea id="s-desc" rows={4} {...register('description')} /></div>
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={!isDirty || update.isPending}>{update.isPending ? 'Saving…' : 'Save changes'}</Button>
            {saved && <span className="text-sm text-success" role="status">Saved</span>}
          </div>
        </form>
      </Section>

      <Section title="Modules" description="Turn on only what this event needs. Everything else stays out of the way.">
        <ul className="divide-y">
          {EVENT_MODULES.map((m) => (
            <li key={m.flag} className="flex items-center justify-between gap-4 py-3">
              <div>
                <Label htmlFor={`m-${m.flag}`} className="text-sm font-medium">{m.label}</Label>
                <p className="text-xs text-muted-foreground">{m.description}</p>
              </div>
              <Switch
                id={`m-${m.flag}`}
                checked={data.features[m.flag]}
                onCheckedChange={(checked) => modules.mutate({ [m.flag]: checked })}
              />
            </li>
          ))}
        </ul>
      </Section>

      {can(PERMISSIONS.EVENT_CREATE) && (
        <Section title="Clone event" description="Start a new edition from this event's structure, forms, collections and public page.">
          <Button variant="outline" onClick={() => setCloning(true)}>Clone this event</Button>
          <CloneEventDialog open={cloning} onOpenChange={setCloning} sourceName={event.name} />
        </Section>
      )}

      {can(PERMISSIONS.EVENT_DELETE, eventId) && (
        <Section title="Delete event" description="Permanently removes the event, its structure and settings.">
          <Button variant="destructive" onClick={() => setConfirmDelete(true)}>Delete this event</Button>
          <ConfirmDialog
            open={confirmDelete}
            onOpenChange={setConfirmDelete}
            title={`Delete ${event.name}?`}
            description="This permanently deletes the event and everything inside it. This can't be undone."
            confirmLabel="Delete event"
            pending={del.isPending}
            onConfirm={() => del.mutate(undefined, { onSuccess: () => navigate(`/o/${org.slug}/events`, { replace: true }) })}
          />
        </Section>
      )}
    </div>
  );
}
