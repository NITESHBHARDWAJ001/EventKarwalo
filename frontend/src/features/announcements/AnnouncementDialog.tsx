import { useEffect, useState } from 'react';
import { ApiError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useSubEvents } from '@/features/events/events.api';
import { useOrg } from '@/hooks/useOrg';
import { PERMISSIONS } from '@/config/permissions';
import { cn } from '@/lib/utils';
import { fromLocalInput, toLocalInput } from '@/utils/format';
import { AUDIENCES, useAnnouncementActions, type Announcement, type Audience, type Priority } from './announcements.api';

const PRIORITIES: { value: Priority; label: string; tone: string }[] = [
  { value: 'NORMAL', label: 'Normal', tone: 'border-primary bg-primary/5 text-primary' },
  { value: 'IMPORTANT', label: 'Important', tone: 'border-warning bg-warning/10 text-warning' },
  { value: 'URGENT', label: 'Urgent', tone: 'border-destructive bg-destructive/10 text-destructive' },
];
const selectClass = 'h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

interface Props {
  eventId: string;
  /** null = closed, 'new' = compose, Announcement = edit */
  item: Announcement | 'new' | null;
  onOpenChange: (open: boolean) => void;
}

export function AnnouncementDialog({ eventId, item, onOpenChange }: Props) {
  const { org, can } = useOrg();
  const existing = item && item !== 'new' ? item : null;
  const actions = useAnnouncementActions(org.id, eventId);
  const subEvents = useSubEvents(org.id, eventId);
  const canPublish = can(PERMISSIONS.ANNOUNCEMENT_PUBLISH, eventId);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [priority, setPriority] = useState<Priority>('NORMAL');
  const [audience, setAudience] = useState<Audience>('EVERYONE');
  const [subEventId, setSubEventId] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [expiresAt, setExpiresAt] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (item === null) return;
    setTitle(existing?.title ?? '');
    setContent(existing?.content ?? '');
    setPriority(existing?.priority ?? 'NORMAL');
    setAudience(existing?.audience ?? 'EVERYONE');
    setSubEventId(existing?.subEventId ?? '');
    setIsPublic(existing?.isPublic ?? false);
    setExpiresAt(toLocalInput(existing?.expiresAt ?? null));
    setError(null);
  }, [item, existing]);

  const submit = (publish: boolean) => {
    setError(null);
    if (title.trim().length < 2) return setError('Give the announcement a title.');
    if (content.trim().length < 2) return setError('Write the message.');
    if (audience === 'SUB_EVENT' && !subEventId) return setError('Choose which sub-event to address.');
    actions.save.mutate(
      {
        id: existing?.id, publish,
        input: { title: title.trim(), content: content.trim(), priority, audience, subEventId: audience === 'SUB_EVENT' ? subEventId : null, isPublic, expiresAt: fromLocalInput(expiresAt) },
      },
      { onSuccess: () => onOpenChange(false), onError: (e) => setError(e instanceof ApiError ? e.message : 'Could not save the announcement.') },
    );
  };

  const alreadyPublished = Boolean(existing?.publishedAt);

  return (
    <Dialog open={item !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={(e) => { e.preventDefault(); submit(false); }} className="space-y-4" noValidate>
          <DialogHeader>
            <DialogTitle>{existing ? 'Edit announcement' : 'New announcement'}</DialogTitle>
            <DialogDescription>Say it once, to exactly the people who need to hear it.</DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5"><Label htmlFor="an-title">Title</Label><Input id="an-title" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="an-body">Message</Label><Textarea id="an-body" rows={5} value={content} onChange={(e) => setContent(e.target.value)} /></div>

          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Priority</legend>
            <div className="flex gap-2" role="radiogroup">
              {PRIORITIES.map((p) => (
                <label key={p.value} className={cn('flex-1 cursor-pointer rounded-lg border px-3 py-2 text-center text-sm transition-colors', priority === p.value ? p.tone : 'hover:bg-muted')}>
                  <input type="radio" name="priority" className="sr-only" checked={priority === p.value} onChange={() => setPriority(p.value)} />{p.label}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="an-aud">Send to</Label>
              <select id="an-aud" className={selectClass} value={audience} onChange={(e) => setAudience(e.target.value as Audience)}>
                {AUDIENCES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
            </div>
            {audience === 'SUB_EVENT' ? (
              <div className="space-y-1.5">
                <Label htmlFor="an-sub">Sub-event</Label>
                <select id="an-sub" className={selectClass} value={subEventId} onChange={(e) => setSubEventId(e.target.value)}>
                  <option value="">Choose…</option>
                  {subEvents.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            ) : (
              <div className="space-y-1.5"><Label htmlFor="an-exp">Expires <span className="text-muted-foreground">(optional)</span></Label><Input id="an-exp" type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} /></div>
            )}
          </div>
          {audience === 'SUB_EVENT' && (
            <div className="space-y-1.5"><Label htmlFor="an-exp2">Expires <span className="text-muted-foreground">(optional)</span></Label><Input id="an-exp2" type="datetime-local" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} /></div>
          )}

          <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div><Label htmlFor="an-pub" className="text-sm font-medium">Show on the public event page</Label><p className="text-xs text-muted-foreground">Visible to anyone with the link once published.</p></div>
            <Switch id="an-pub" checked={isPublic} onCheckedChange={setIsPublic} />
          </div>

          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" variant={canPublish && !alreadyPublished ? 'outline' : 'default'} disabled={actions.save.isPending}>
              {alreadyPublished ? 'Save changes' : 'Save as draft'}
            </Button>
            {canPublish && !alreadyPublished && <Button type="button" disabled={actions.save.isPending} onClick={() => submit(true)}>Publish now</Button>}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
